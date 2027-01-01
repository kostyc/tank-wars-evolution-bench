import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  getPlayerDisplayColor,
  PLAYFIELD_HEIGHT,
  PLAYFIELD_WIDTH,
  SHIELD_RADIUS,
  TANK_BARREL_LENGTH,
  WEAPONS,
} from '../engine/catalog';
import {
  CELL_ADDED_DIRT,
  CELL_DIRT_DARK,
  CELL_DIRT_LIGHT,
  CELL_DIRT_MID,
  CELL_EMPTY,
  CELL_ROCK,
  CELL_SURFACE,
  Terrain,
} from '../engine/terrain';
import type {
  ActiveTerrainType,
  ActiveWallMode,
  ExplosionEffect,
  GraphicsQuality,
  NapalmParticle,
  PlayerState,
  Projectile,
  RailgunBeam,
  TankState,
  TracerArc,
} from '../engine/types';
import type { ReplayFrame } from './replay';

const WORLD_SCALE = 0.25;
const WORLD_WIDTH = PLAYFIELD_WIDTH * WORLD_SCALE; // 160
const WORLD_HEIGHT = PLAYFIELD_HEIGHT * WORLD_SCALE; // 97
const TERRAIN_DEPTH = 14; // Z from -7 to +7

function simToWorldX(x: number): number {
  return (x - PLAYFIELD_WIDTH / 2) * WORLD_SCALE;
}

function simToWorldY(y: number): number {
  return (PLAYFIELD_HEIGHT - y) * WORLD_SCALE;
}

interface BiomeTheme {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunColor: number;
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  fogColor: number;
  fogDensity: number;
  surfaceRgb: [number, number, number];
  dirtLightRgb: [number, number, number];
  dirtMidRgb: [number, number, number];
  dirtDarkRgb: [number, number, number];
  rockRgb: [number, number, number];
  addedDirtRgb: [number, number, number];
  bgMountainColor: number;
}

const BIOMES: Record<ActiveTerrainType, BiomeTheme> = {
  rolling_hills: {
    skyTop: '#0d2247',
    skyMid: '#2a5f9e',
    skyHorizon: '#f2b880',
    sunColor: 0xffe4b5,
    sunPos: [95, 115, 75],
    hemiSky: 0x8ec5ff,
    hemiGround: 0x3b4d2b,
    fogColor: 0x7a96b4,
    fogDensity: 0.0024,
    surfaceRgb: [72, 168, 86],
    dirtLightRgb: [148, 108, 72],
    dirtMidRgb: [112, 78, 52],
    dirtDarkRgb: [76, 56, 44],
    rockRgb: [68, 74, 86],
    addedDirtRgb: [168, 128, 82],
    bgMountainColor: 0x2c4766,
  },
  mountains: {
    skyTop: '#09152b',
    skyMid: '#1f3e6e',
    skyHorizon: '#9fc5e8',
    sunColor: 0xdbeeff,
    sunPos: [-90, 125, 80],
    hemiSky: 0xaad4ff,
    hemiGround: 0x2f384a,
    fogColor: 0x6280a6,
    fogDensity: 0.0026,
    surfaceRgb: [226, 236, 248],
    dirtLightRgb: [132, 140, 154],
    dirtMidRgb: [94, 102, 116],
    dirtDarkRgb: [64, 70, 82],
    rockRgb: [48, 54, 66],
    addedDirtRgb: [152, 144, 132],
    bgMountainColor: 0x1e314d,
  },
  canyons: {
    skyTop: '#1a112b',
    skyMid: '#7d3848',
    skyHorizon: '#f5a15b',
    sunColor: 0xffb870,
    sunPos: [105, 88, 65],
    hemiSky: 0xffb88c,
    hemiGround: 0x5c2d1f,
    fogColor: 0x995a46,
    fogDensity: 0.0025,
    surfaceRgb: [204, 118, 68],
    dirtLightRgb: [184, 96, 56],
    dirtMidRgb: [145, 70, 44],
    dirtDarkRgb: [104, 50, 36],
    rockRgb: [78, 44, 40],
    addedDirtRgb: [208, 138, 86],
    bgMountainColor: 0x4f2a30,
  },
  islands: {
    skyTop: '#0b2c4d',
    skyMid: '#1f7aa6',
    skyHorizon: '#bce7f0',
    sunColor: 0xfff3cc,
    sunPos: [70, 130, 90],
    hemiSky: 0x9de4ff,
    hemiGround: 0x1f6270,
    fogColor: 0x7cb8cc,
    fogDensity: 0.0021,
    surfaceRgb: [224, 206, 148],
    dirtLightRgb: [186, 162, 112],
    dirtMidRgb: [138, 120, 86],
    dirtDarkRgb: [92, 82, 68],
    rockRgb: [72, 82, 92],
    addedDirtRgb: [205, 182, 128],
    bgMountainColor: 0x265d75,
  },
};

interface Particle {
  active: boolean;
  kind: 'fire' | 'smoke' | 'dirt' | 'spark' | 'napalm';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  color: THREE.Color;
}

interface TankRig {
  root: THREE.Group;
  hullMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  turretPivot: THREE.Group;
  barrelPivot: THREE.Group;
  shieldMesh: THREE.Mesh;
  shieldMat: THREE.MeshPhysicalMaterial;
  chuteGroup: THREE.Group;
  turnRing: THREE.Mesh;
}

interface QualityPreset {
  maxDpr: number;
  shadows: boolean;
  shadowMapSize: number;
  bloom: boolean;
  maxParticles: number;
}

const QUALITY_PRESETS: Record<GraphicsQuality, QualityPreset> = {
  low: {
    maxDpr: 1.25,
    shadows: false,
    shadowMapSize: 512,
    bloom: false,
    maxParticles: 360,
  },
  medium: {
    maxDpr: 2,
    shadows: true,
    shadowMapSize: 1024,
    bloom: true,
    maxParticles: 850,
  },
  high: {
    maxDpr: 2,
    shadows: true,
    shadowMapSize: 2048,
    bloom: true,
    maxParticles: 1500,
  },
};

export interface RenderOptions {
  colorblindMode: boolean;
  reducedMotion: boolean;
  activePlayerId: number | null;
  phase: 'aiming' | 'firing' | 'settling' | 'round_over';
  isReplay: boolean;
  replayFrame: ReplayFrame | null;
  replayKillPos?: { x: number; y: number };
}

export class Modern3DRenderer {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  private quality: GraphicsQuality = 'medium';
  private width = 1280;
  private height = 800;

  // Lighting & Sky
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private blastLights: THREE.PointLight[] = [];
  private skyMesh: THREE.Mesh;
  private skyCanvas: HTMLCanvasElement;
  private skyTexture: THREE.CanvasTexture;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private bgGroup: THREE.Group;
  private cloudGroup: THREE.Group;
  private currentBiome: ActiveTerrainType = 'rolling_hills';

  // Destructible 3D Terrain
  private terrainCanvas: HTMLCanvasElement;
  private terrainCtx: CanvasRenderingContext2D;
  private terrainTexture: THREE.CanvasTexture;
  private terrainFrontMesh: THREE.Mesh;
  private terrainBackMesh: THREE.Mesh;
  private terrainTopMesh: THREE.Mesh;
  private terrainTopGeom: THREE.BufferGeometry;
  private terrainTopCols = 160;
  private terrainTopRows = 8;
  private terrainImageData: ImageData;

  // Water (Islands)
  private waterMesh: THREE.Mesh;
  private waterGeom: THREE.PlaneGeometry;
  private waterBaseY: Float32Array;

  // Walls
  private wallGroup: THREE.Group;
  private wallLeftMat: THREE.MeshStandardMaterial;
  private wallRightMat: THREE.MeshStandardMaterial;
  private currentWallMode: ActiveWallMode = 'open';

  // Entities
  private tankRigs: Map<number, TankRig> = new Map();
  private projectileMeshes: Map<number, THREE.Mesh> = new Map();
  private trailLines: Map<number, THREE.Line> = new Map();
  private beamMeshes: THREE.Mesh[] = [];
  private tracerLine: THREE.Line;
  private aimPreviewLine: THREE.Line;
  private shockwaveMeshes: THREE.Mesh[] = [];

  // Particle System (InstancedMesh)
  private particles: Particle[] = [];
  private particleMesh: THREE.InstancedMesh;
  private particleLimit = QUALITY_PRESETS.medium.maxParticles;
  private dummyObj = new THREE.Object3D();
  private windMotes: THREE.Points;
  private windMotePos: Float32Array;

  // Dynamic Camera State
  private camPos = new THREE.Vector3(0, 56, 152);
  private camTarget = new THREE.Vector3(0, 42, 0);
  private desiredCamPos = new THREE.Vector3(0, 56, 152);
  private desiredCamTarget = new THREE.Vector3(0, 42, 0);
  private elapsed = 0;
  private seenExplosions = new WeakSet<ExplosionEffect>();
  private lastReplayTerrainRef: Uint8Array | null = null;
  private raycaster = new THREE.Raycaster();
  private combatPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

  constructor(container: HTMLElement, initialQuality: GraphicsQuality = 'medium') {
    this.quality = initialQuality;
    this.particleLimit = QUALITY_PRESETS[initialQuality].maxParticles;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = QUALITY_PRESETS[initialQuality].shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'gl-canvas';
    container.appendChild(this.canvas);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x7a96b4, 0.0024);

    this.camera = new THREE.PerspectiveCamera(42, 16 / 10, 0.5, 900);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0x8ec5ff, 0x3b4d2b, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe4b5, 2.35);
    this.sunLight.position.set(95, 115, 75);
    this.sunLight.castShadow = QUALITY_PRESETS[initialQuality].shadows;
    this.sunLight.shadow.mapSize.setScalar(QUALITY_PRESETS[initialQuality].shadowMapSize);
    this.sunLight.shadow.camera.left = -95;
    this.sunLight.shadow.camera.right = 95;
    this.sunLight.shadow.camera.top = 95;
    this.sunLight.shadow.camera.bottom = -20;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 300;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0x66aaff, 0.55);
    rimLight.position.set(-80, 50, -90);
    this.scene.add(rimLight);

    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xff8833, 0, 55, 1.6);
      pl.visible = false;
      this.scene.add(pl);
      this.blastLights.push(pl);
    }

    // Sky Dome
    this.skyCanvas = document.createElement('canvas');
    this.skyCanvas.width = 512;
    this.skyCanvas.height = 256;
    this.skyTexture = new THREE.CanvasTexture(this.skyCanvas);
    this.skyTexture.colorSpace = THREE.SRGBColorSpace;
    const skyGeom = new THREE.SphereGeometry(420, 32, 20);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.skyTexture,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeom, skyMat);
    this.scene.add(this.skyMesh);

    // Distant Parallax Backdrop & Clouds
    this.bgGroup = new THREE.Group();
    this.scene.add(this.bgGroup);
    this.cloudGroup = new THREE.Group();
    this.scene.add(this.cloudGroup);
    this.buildBackdropMeshes();

    // Destructible 3D Terrain Cross-Section & Top Surface
    this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = PLAYFIELD_WIDTH;
    this.terrainCanvas.height = PLAYFIELD_HEIGHT;
    const tCtx = this.terrainCanvas.getContext('2d');
    if (!tCtx) throw new Error('Failed to create 2D terrain texture context');
    this.terrainCtx = tCtx;
    this.terrainImageData = this.terrainCtx.createImageData(PLAYFIELD_WIDTH, PLAYFIELD_HEIGHT);
    this.terrainTexture = new THREE.CanvasTexture(this.terrainCanvas);
    this.terrainTexture.colorSpace = THREE.SRGBColorSpace;
    this.terrainTexture.minFilter = THREE.LinearFilter;
    this.terrainTexture.magFilter = THREE.LinearFilter;

    const sliceGeom = new THREE.PlaneGeometry(WORLD_WIDTH, WORLD_HEIGHT);
    const frontMat = new THREE.MeshStandardMaterial({
      map: this.terrainTexture,
      transparent: true,
      alphaTest: 0.45,
      roughness: 0.88,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    this.terrainFrontMesh = new THREE.Mesh(sliceGeom, frontMat);
    this.terrainFrontMesh.position.set(0, WORLD_HEIGHT / 2, TERRAIN_DEPTH / 2);
    this.terrainFrontMesh.receiveShadow = true;
    this.terrainFrontMesh.castShadow = true;
    this.scene.add(this.terrainFrontMesh);

    this.terrainBackMesh = new THREE.Mesh(sliceGeom, frontMat);
    this.terrainBackMesh.position.set(0, WORLD_HEIGHT / 2, -TERRAIN_DEPTH / 2);
    this.terrainBackMesh.receiveShadow = true;
    this.scene.add(this.terrainBackMesh);

    // Sculpted 3D Top Terrain Surface Mesh
    this.terrainTopGeom = this.createTerrainTopGeometry();
    const topMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    this.terrainTopMesh = new THREE.Mesh(this.terrainTopGeom, topMat);
    this.terrainTopMesh.receiveShadow = true;
    this.terrainTopMesh.castShadow = true;
    this.scene.add(this.terrainTopMesh);

    // Animated PBR Water Plane (shown on Islands terrain)
    this.waterGeom = new THREE.PlaneGeometry(WORLD_WIDTH + 60, 75, 48, 12);
    this.waterGeom.rotateX(-Math.PI / 2);
    const posAttr = this.waterGeom.attributes.position as THREE.BufferAttribute;
    this.waterBaseY = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      this.waterBaseY[i] = posAttr.getY(i);
    }
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b7da8,
      emissive: 0x042438,
      roughness: 0.14,
      metalness: 0.15,
      transmission: 0.45,
      transparent: true,
      opacity: 0.86,
      reflectivity: 0.85,
    });
    this.waterMesh = new THREE.Mesh(this.waterGeom, waterMat);
    this.waterMesh.visible = false;
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);

    // Wall Boundary Indicators (sleek tactical side rails)
    this.wallGroup = new THREE.Group();
    const wallGeom = new THREE.BoxGeometry(0.45, WORLD_HEIGHT + 4, 3.2);
    this.wallLeftMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.18,
      roughness: 0.35,
    });
    this.wallRightMat = this.wallLeftMat.clone();
    const leftWall = new THREE.Mesh(wallGeom, this.wallLeftMat);
    leftWall.position.set(-WORLD_WIDTH / 2 - 0.35, WORLD_HEIGHT / 2, 0);
    const rightWall = new THREE.Mesh(wallGeom, this.wallRightMat);
    rightWall.position.set(WORLD_WIDTH / 2 + 0.35, WORLD_HEIGHT / 2, 0);
    this.wallGroup.add(leftWall, rightWall);
    this.scene.add(this.wallGroup);

    // Tracer & Aim Preview Lines
    const tracerMat = new THREE.LineDashedMaterial({
      color: 0x67e8f9,
      dashSize: 1.5,
      gapSize: 1.0,
      transparent: true,
      opacity: 0.88,
    });
    this.tracerLine = new THREE.Line(new THREE.BufferGeometry(), tracerMat);
    this.tracerLine.visible = false;
    this.scene.add(this.tracerLine);

    const aimMat = new THREE.LineBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.72,
    });
    this.aimPreviewLine = new THREE.Line(new THREE.BufferGeometry(), aimMat);
    this.aimPreviewLine.visible = false;
    this.scene.add(this.aimPreviewLine);

    // Instanced GPU Particle Pool
    const partGeom = new THREE.DodecahedronGeometry(0.65, 0);
    const partMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.5,
      metalness: 0.1,
      emissive: 0x221100,
      emissiveIntensity: 0.35,
    });
    this.particleMesh = new THREE.InstancedMesh(partGeom, partMat, 1600);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.count = 0;
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);

    // Ambient Wind Motes
    const moteCount = 160;
    this.windMotePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      this.windMotePos[i * 3] = (Math.random() - 0.5) * (WORLD_WIDTH + 60);
      this.windMotePos[i * 3 + 1] = 8 + Math.random() * (WORLD_HEIGHT + 24);
      this.windMotePos[i * 3 + 2] = (Math.random() - 0.5) * 65;
    }
    const moteGeom = new THREE.BufferGeometry();
    moteGeom.setAttribute('position', new THREE.BufferAttribute(this.windMotePos, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0xe2f1ff,
      size: 0.65,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.windMotes = new THREE.Points(moteGeom, moteMat);
    this.scene.add(this.windMotes);

    this.applyBiome('rolling_hills');
    this.setupPostProcessing();
    this.resize(container.clientWidth || 1280, container.clientHeight || 800);
  }

  private setupPostProcessing(): void {
    const preset = QUALITY_PRESETS[this.quality];
    if (!preset.bloom) {
      this.composer = null;
      this.bloomPass = null;
      return;
    }
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      this.quality === 'high' ? 0.42 : 0.32,
      0.55,
      0.78,
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.bloomPass = bloom;
  }

  setQuality(quality: GraphicsQuality): void {
    if (this.quality === quality) return;
    this.quality = quality;
    const preset = QUALITY_PRESETS[quality];
    this.particleLimit = preset.maxParticles;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.sunLight.castShadow = preset.shadows;
    this.sunLight.shadow.mapSize.setScalar(preset.shadowMapSize);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.setupPostProcessing();
    this.resize(this.width, this.height);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(320, width);
    this.height = Math.max(240, height);
    const dpr = Math.min(window.devicePixelRatio || 1, QUALITY_PRESETS[this.quality].maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(this.width, this.height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(this.width, this.height);
    }
  }

  private buildBackdropMeshes(): void {
    // Distant mountain silhouettes behind the valley
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0x2c4766,
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
    });
    for (let i = 0; i < 11; i++) {
      const h = 38 + ((i * 29) % 45);
      const r = 28 + ((i * 17) % 24);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), ridgeMat);
      cone.position.set(-165 + i * 33, h * 0.35 - 6, -68 - (i % 3) * 24);
      cone.rotation.y = i * 0.7;
      this.bgGroup.add(cone);
    }

    // Drifting low-poly clouds
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      roughness: 1.0,
      metalness: 0.0,
      transparent: true,
      opacity: 0.72,
    });
    for (let i = 0; i < 9; i++) {
      const cluster = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(
          new THREE.DodecahedronGeometry(4.5 + (p === 1 ? 2.2 : 0), 1),
          cloudMat,
        );
        puff.position.set((p - 1) * 5.2, p === 1 ? 1.5 : 0, (p - 1) * 1.1);
        puff.scale.set(1.4, 0.55, 0.85);
        cluster.add(puff);
      }
      cluster.position.set(-140 + i * 36, 76 + (i % 3) * 11, -35 - (i % 4) * 18);
      this.cloudGroup.add(cluster);
    }
  }

  private applyBiome(type: ActiveTerrainType): void {
    this.currentBiome = type;
    const theme = BIOMES[type];

    // Update sky gradient texture + sun disc
    const ctx = this.skyCanvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, this.skyCanvas.height);
      grad.addColorStop(0, theme.skyTop);
      grad.addColorStop(0.55, theme.skyMid);
      grad.addColorStop(0.92, theme.skyHorizon);
      grad.addColorStop(1, theme.skyTop);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.skyCanvas.width, this.skyCanvas.height);

      // Glowing sun disc
      const sunX = this.skyCanvas.width * 0.72;
      const sunY = this.skyCanvas.height * 0.34;
      const radGrad = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, 46);
      radGrad.addColorStop(0, 'rgba(255,252,235,1)');
      radGrad.addColorStop(0.25, 'rgba(255,230,175,0.65)');
      radGrad.addColorStop(1, 'rgba(255,200,140,0)');
      ctx.fillStyle = radGrad;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 46, 0, Math.PI * 2);
      ctx.fill();

      this.skyTexture.needsUpdate = true;

      // Update procedural PMREM environment for PBR reflections
      this.envRT?.dispose();
      this.skyTexture.mapping = THREE.EquirectangularReflectionMapping;
      this.envRT = this.pmremGenerator.fromEquirectangular(this.skyTexture);
      this.scene.environment = this.envRT.texture;
    }

    this.sunLight.color.setHex(theme.sunColor);
    this.sunLight.position.set(...theme.sunPos);
    this.hemiLight.color.setHex(theme.hemiSky);
    this.hemiLight.groundColor.setHex(theme.hemiGround);
    this.scene.fog = new THREE.FogExp2(theme.fogColor, theme.fogDensity);

    for (const child of this.bgGroup.children) {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
        child.material.color.setHex(theme.bgMountainColor);
      }
    }
  }

  private applyWallVisual(wallMode: ActiveWallMode): void {
    this.currentWallMode = wallMode;
    switch (wallMode) {
      case 'open':
        this.wallGroup.visible = false;
        break;
      case 'wrap':
        this.wallGroup.visible = true;
        this.wallLeftMat.color.setHex(0x38bdf8);
        this.wallLeftMat.emissive.setHex(0x38bdf8);
        this.wallLeftMat.opacity = 0.24;
        break;
      case 'bounce':
        this.wallGroup.visible = true;
        this.wallLeftMat.color.setHex(0xfacc15);
        this.wallLeftMat.emissive.setHex(0xf59e0b);
        this.wallLeftMat.opacity = 0.34;
        break;
      case 'concrete':
        this.wallGroup.visible = true;
        this.wallLeftMat.color.setHex(0x94a3b8);
        this.wallLeftMat.emissive.setHex(0x334155);
        this.wallLeftMat.opacity = 0.72;
        break;
      default: {
        const _exhaustive: never = wallMode;
        throw new Error(`Unhandled wall mode: ${String(_exhaustive)}`);
      }
    }
    this.wallRightMat.color.copy(this.wallLeftMat.color);
    this.wallRightMat.emissive.copy(this.wallLeftMat.emissive);
    this.wallRightMat.opacity = this.wallLeftMat.opacity;
  }

  private createTerrainTopGeometry(): THREE.BufferGeometry {
    const cols = this.terrainTopCols;
    const rows = this.terrainTopRows;
    const vertCount = (cols + 1) * (rows + 1);
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const indices: number[] = [];

    for (let r = 0; r <= rows; r++) {
      const vFrac = r / rows;
      const z = (vFrac - 0.5) * TERRAIN_DEPTH;
      for (let c = 0; c <= cols; c++) {
        const uFrac = c / cols;
        const idx = r * (cols + 1) + c;
        positions[idx * 3] = (uFrac - 0.5) * WORLD_WIDTH;
        positions[idx * 3 + 1] = 20;
        positions[idx * 3 + 2] = z;
        colors[idx * 3] = 0.3;
        colors[idx * 3 + 1] = 0.6;
        colors[idx * 3 + 2] = 0.3;
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = a + 1;
        const d = (r + 1) * (cols + 1) + c;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.setIndex(indices);
    return geom;
  }

  private syncTerrainMeshes(cells: Uint8Array, terrainType: ActiveTerrainType): void {
    const theme = BIOMES[terrainType];
    const data = this.terrainImageData.data;
    const w = PLAYFIELD_WIDTH;
    const h = PLAYFIELD_HEIGHT;

    // 1. Update Front/Back PBR Cross-Section Texture with strata + grain
    for (let y = 0; y < h; y++) {
      const rowOffset = y * w;
      for (let x = 0; x < w; x++) {
        const cell = cells[rowOffset + x];
        const pIdx = (rowOffset + x) * 4;
        if (cell === CELL_EMPTY) {
          data[pIdx + 3] = 0;
          continue;
        }
        let rgb = theme.dirtMidRgb;
        if (cell === CELL_SURFACE) rgb = theme.surfaceRgb;
        else if (cell === CELL_DIRT_LIGHT) rgb = theme.dirtLightRgb;
        else if (cell === CELL_DIRT_MID) rgb = theme.dirtMidRgb;
        else if (cell === CELL_DIRT_DARK) rgb = theme.dirtDarkRgb;
        else if (cell === CELL_ROCK) rgb = theme.rockRgb;
        else if (cell === CELL_ADDED_DIRT) rgb = theme.addedDirtRgb;

        // Subtle procedural rock/soil grain
        const hash = ((x * 73856093) ^ (y * 19349663)) & 31;
        const grain = (hash - 16) * 0.75;
        data[pIdx] = Math.max(0, Math.min(255, rgb[0] + grain));
        data[pIdx + 1] = Math.max(0, Math.min(255, rgb[1] + grain));
        data[pIdx + 2] = Math.max(0, Math.min(255, rgb[2] + grain));
        data[pIdx + 3] = 255;
      }
    }
    this.terrainCtx.putImageData(this.terrainImageData, 0, 0);
    this.terrainTexture.needsUpdate = true;

    // 2. Update Sculpted 3D Top Surface Mesh
    const posAttr = this.terrainTopGeom.attributes.position as THREE.BufferAttribute;
    const colAttr = this.terrainTopGeom.attributes.color as THREE.BufferAttribute;
    const cols = this.terrainTopCols;
    const rows = this.terrainTopRows;

    const colSurfaceY = new Float32Array(cols + 1);
    const colSurfaceCell = new Uint8Array(cols + 1);
    for (let c = 0; c <= cols; c++) {
      const simX = Math.min(w - 1, Math.round((c / cols) * (w - 1)));
      let surfY = h;
      let surfCell = CELL_EMPTY;
      for (let y = 0; y < h; y++) {
        const val = cells[y * w + simX];
        if (val !== CELL_EMPTY) {
          surfY = y;
          surfCell = val;
          break;
        }
      }
      colSurfaceY[c] = surfY;
      colSurfaceCell[c] = surfCell;
    }

    for (let r = 0; r <= rows; r++) {
      const vFrac = r / rows;
      // Organic Z-relief: slightly mounded in back, bevelled cleanly to front/back edges
      const edgeTaper = Math.sin(vFrac * Math.PI);
      const backLift = (1 - vFrac) * 1.1;
      for (let c = 0; c <= cols; c++) {
        const idx = r * (cols + 1) + c;
        const simY = colSurfaceY[c];
        const cell = colSurfaceCell[c];
        const wy = simToWorldY(simY);
        const microWave = Math.sin(c * 0.45 + r * 0.9) * 0.32 * edgeTaper;
        const finalY = cell === CELL_EMPTY ? -1 : wy + (backLift + microWave) * edgeTaper;
        posAttr.setY(idx, finalY);

        let rgb = theme.dirtMidRgb;
        if (cell === CELL_SURFACE) rgb = theme.surfaceRgb;
        else if (cell === CELL_DIRT_LIGHT) rgb = theme.dirtLightRgb;
        else if (cell === CELL_ADDED_DIRT) rgb = theme.addedDirtRgb;
        else if (cell === CELL_ROCK) rgb = theme.rockRgb;

        const shade = 0.85 + edgeTaper * 0.2;
        colAttr.setXYZ(
          idx,
          Math.min(1, (rgb[0] / 255) * shade),
          Math.min(1, (rgb[1] / 255) * shade),
          Math.min(1, (rgb[2] / 255) * shade),
        );
      }
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.terrainTopGeom.computeVertexNormals();
  }

  private getOrCreateTankRig(playerId: number): TankRig {
    const existing = this.tankRigs.get(playerId);
    if (existing) return existing;

    const root = new THREE.Group();

    const treadMat = new THREE.MeshStandardMaterial({
      color: 0x1e242d,
      roughness: 0.85,
      metalness: 0.25,
    });
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0xff4d5a,
      roughness: 0.35,
      metalness: 0.55,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xff4d5a,
      emissive: 0xff4d5a,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.3,
    });
    const gunMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.32,
      metalness: 0.8,
    });

    // Left & Right Armored Track Pods
    const trackGeom = new THREE.BoxGeometry(4.4, 1.0, 1.0);
    const trackFront = new THREE.Mesh(trackGeom, treadMat);
    trackFront.position.set(0, 0.5, 1.25);
    trackFront.castShadow = true;
    trackFront.receiveShadow = true;
    const trackBack = new THREE.Mesh(trackGeom, treadMat);
    trackBack.position.set(0, 0.5, -1.25);
    trackBack.castShadow = true;
    trackBack.receiveShadow = true;
    root.add(trackFront, trackBack);

    // Main Armored Hull
    const hull = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.35, 2.3), hullMat);
    hull.position.set(0, 1.25, 0);
    hull.castShadow = true;
    hull.receiveShadow = true;
    root.add(hull);

    // Emissive Team Trim Strip
    const trim = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.24, 2.38), accentMat);
    trim.position.set(0, 1.4, 0);
    root.add(trim);

    // Turret Dome & Elevating Cannon Barrel
    const turretPivot = new THREE.Group();
    turretPivot.position.set(0, 2.0, 0);
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.35, 0.95, 12), hullMat);
    dome.castShadow = true;
    turretPivot.add(dome);

    const barrelPivot = new THREE.Group();
    barrelPivot.position.set(0, 0.15, 0);
    const barrelLen = TANK_BARREL_LENGTH * WORLD_SCALE * 1.15;
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, barrelLen, 8),
      gunMat,
    );
    barrel.rotation.z = -Math.PI / 2;
    barrel.position.set(barrelLen / 2, 0, 0);
    barrel.castShadow = true;
    barrelPivot.add(barrel);

    const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.44, 0.44), gunMat);
    muzzleBrake.position.set(barrelLen, 0, 0);
    barrelPivot.add(muzzleBrake);

    turretPivot.add(barrelPivot);
    root.add(turretPivot);

    // 3D Energy Shield Dome
    const shieldMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.7,
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(SHIELD_RADIUS * WORLD_SCALE, 20, 14),
      shieldMat,
    );
    shieldMesh.position.set(0, 1.6, 0);
    shieldMesh.visible = false;
    root.add(shieldMesh);

    // 3D Parachute Canopy
    const chuteGroup = new THREE.Group();
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.7,
      side: THREE.DoubleSide,
    });
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      canopyMat,
    );
    canopy.position.set(0, 4.8, 0);
    chuteGroup.add(canopy);
    chuteGroup.visible = false;
    root.add(chuteGroup);

    // Active Turn Tactical Ground Ring
    const turnRing = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.15, 28),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    );
    turnRing.rotation.x = -Math.PI / 2;
    turnRing.position.set(0, 0.25, 0);
    turnRing.visible = false;
    root.add(turnRing);

    this.scene.add(root);
    const rig: TankRig = {
      root,
      hullMat,
      accentMat,
      turretPivot,
      barrelPivot,
      shieldMesh,
      shieldMat,
      chuteGroup,
      turnRing,
    };
    this.tankRigs.set(playerId, rig);
    return rig;
  }

  private spawnExplosionParticles(exp: ExplosionEffect): void {
    const wx = simToWorldX(exp.x);
    const wy = simToWorldY(exp.y);
    const r = exp.maxRadius * WORLD_SCALE;
    const scaleCount = this.quality === 'high' ? 1.35 : this.quality === 'low' ? 0.5 : 1.0;

    if (exp.isDirt) {
      const count = Math.round(26 * scaleCount);
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 8 + Math.random() * 22;
        this.pushParticle({
          kind: 'dirt',
          x: wx + (Math.random() - 0.5) * r,
          y: wy + Math.random() * 2,
          z: (Math.random() - 0.5) * 4,
          vx: Math.cos(ang) * spd,
          vy: 10 + Math.random() * 24,
          vz: (Math.random() - 0.5) * 14,
          life: 0.6 + Math.random() * 0.6,
          size: 0.45 + Math.random() * 0.5,
          color: new THREE.Color(0xc2935b),
        });
      }
      return;
    }

    const baseColor = new THREE.Color(exp.color);
    const fireCount = Math.round((16 + exp.maxRadius * 0.45) * scaleCount);
    const smokeCount = Math.round((10 + exp.maxRadius * 0.25) * scaleCount);
    const dirtCount = Math.round((12 + exp.maxRadius * 0.25) * scaleCount);

    for (let i = 0; i < fireCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.35) * Math.PI;
      const spd = (6 + Math.random() * (14 + r * 2.2));
      this.pushParticle({
        kind: i % 3 === 0 ? 'spark' : 'fire',
        x: wx,
        y: wy,
        z: (Math.random() - 0.5) * 2.5,
        vx: Math.cos(theta) * Math.cos(phi) * spd,
        vy: Math.sin(phi) * spd + 6,
        vz: Math.sin(theta) * Math.cos(phi) * spd * 0.55,
        life: 0.3 + Math.random() * 0.55,
        size: i % 3 === 0 ? 0.32 : 0.6 + Math.random() * (r * 0.28),
        color: i % 2 === 0 ? baseColor.clone().lerp(new THREE.Color(0xfff4c2), 0.55) : baseColor.clone(),
      });
    }

    for (let i = 0; i < smokeCount; i++) {
      this.pushParticle({
        kind: 'smoke',
        x: wx + (Math.random() - 0.5) * r * 0.8,
        y: wy + Math.random() * r * 0.5,
        z: (Math.random() - 0.5) * 4,
        vx: (Math.random() - 0.5) * 8,
        vy: 6 + Math.random() * 11,
        vz: (Math.random() - 0.5) * 6,
        life: 1.0 + Math.random() * 1.4,
        size: 0.9 + Math.random() * (r * 0.35),
        color: new THREE.Color(0x333942),
      });
    }

    for (let i = 0; i < dirtCount; i++) {
      const ang = (Math.random() - 0.5) * Math.PI;
      const spd = 12 + Math.random() * (20 + r * 1.5);
      this.pushParticle({
        kind: 'dirt',
        x: wx,
        y: wy,
        z: (Math.random() - 0.5) * 3,
        vx: Math.sin(ang) * spd,
        vy: Math.cos(ang) * spd + 8,
        vz: (Math.random() - 0.5) * 14,
        life: 0.7 + Math.random() * 0.85,
        size: 0.38 + Math.random() * 0.4,
        color: new THREE.Color(0x6b5340),
      });
    }

    // Shockwave Ring for medium/large blasts
    if (exp.maxRadius >= 24) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 1.0, 32),
        new THREE.MeshBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ring.position.set(wx, wy, 2.5);
      ring.userData = { age: 0, duration: 0.45, maxScale: r * 2.1 };
      this.scene.add(ring);
      this.shockwaveMeshes.push(ring);
    }
  }

  private pushParticle(cfg: Omit<Particle, 'active' | 'age'>): void {
    if (this.particles.length >= this.particleLimit) {
      this.particles.shift();
    }
    this.particles.push({ ...cfg, active: true, age: 0 });
  }

  private stepParticles(dt: number, wind: number, napalm: NapalmParticle[]): void {
    // Emit flickering flame/smoke particles from live napalm
    for (const n of napalm) {
      if (Math.random() < 0.45) {
        this.pushParticle({
          kind: 'napalm',
          x: simToWorldX(n.x) + (Math.random() - 0.5) * 0.8,
          y: simToWorldY(n.y) + 0.5,
          z: (Math.random() - 0.5) * 2.5,
          vx: wind * 0.12 + (Math.random() - 0.5) * 3,
          vy: 5 + Math.random() * 8,
          vz: (Math.random() - 0.5) * 2,
          life: 0.25 + Math.random() * 0.25,
          size: 0.55 + Math.random() * 0.45,
          color: new THREE.Color(Math.random() > 0.4 ? 0xff6b00 : 0xfef08a),
        });
      }
    }

    let writeIdx = 0;
    const windDrift = wind * 0.24;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) continue;

      const t = p.age / p.life;
      if (p.kind === 'dirt' || p.kind === 'spark') {
        p.vy -= 48 * dt;
      } else if (p.kind === 'smoke') {
        p.vx += (windDrift - p.vx) * 1.4 * dt;
        p.vy += 2.5 * dt;
      } else if (p.kind === 'fire' || p.kind === 'napalm') {
        p.vx += windDrift * 0.5 * dt;
        p.vy += 4.5 * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const scale =
        p.kind === 'smoke'
          ? p.size * (0.65 + t * 1.9) * (1 - t * 0.35)
          : p.size * Math.max(0.05, 1 - t);

      this.dummyObj.position.set(p.x, p.y, p.z);
      this.dummyObj.scale.setScalar(scale);
      this.dummyObj.rotation.set(p.age * 3, p.age * 2, 0);
      this.dummyObj.updateMatrix();
      this.particleMesh.setMatrixAt(writeIdx, this.dummyObj.matrix);
      this.particleMesh.setColorAt(writeIdx, p.color);
      this.particles[writeIdx] = p;
      writeIdx++;
    }
    this.particles.length = writeIdx;
    this.particleMesh.count = writeIdx;
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }

    // Update shockwave rings
    for (let i = this.shockwaveMeshes.length - 1; i >= 0; i--) {
      const ring = this.shockwaveMeshes[i];
      ring.userData.age += dt;
      const frac = ring.userData.age / ring.userData.duration;
      if (frac >= 1) {
        this.scene.remove(ring);
        ring.geometry.dispose();
        (ring.material as THREE.Material).dispose();
        this.shockwaveMeshes.splice(i, 1);
      } else {
        ring.scale.setScalar(1 + frac * ring.userData.maxScale);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - frac) * 0.78;
      }
    }

    // Drift ambient wind motes & clouds
    const moteAttr = this.windMotes.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < moteAttr.count; i++) {
      let mx = moteAttr.getX(i) + (wind * 0.45 + 1.2) * dt;
      let my = moteAttr.getY(i) + Math.sin(this.elapsed * 1.4 + i) * 0.6 * dt;
      if (mx > WORLD_WIDTH / 2 + 30) mx = -WORLD_WIDTH / 2 - 30;
      if (mx < -WORLD_WIDTH / 2 - 30) mx = WORLD_WIDTH / 2 + 30;
      if (my < 4) my = WORLD_HEIGHT + 16;
      moteAttr.setXY(i, mx, my);
    }
    moteAttr.needsUpdate = true;

    for (const cloud of this.cloudGroup.children) {
      cloud.position.x += wind * 0.08 * dt;
      if (cloud.position.x > 190) cloud.position.x = -190;
      if (cloud.position.x < -190) cloud.position.x = 190;
    }
  }

  private updateCamera(
    dt: number,
    tanks: TankState[],
    projectiles: Projectile[],
    screenShake: number,
    opts: RenderOptions,
  ): void {
    // Default full battlefield overview
    this.desiredCamTarget.set(0, 40, 0);
    this.desiredCamPos.set(0, 56, 150);

    if (opts.isReplay && opts.replayFrame) {
      const rf = opts.replayFrame;
      if (rf.projectiles.length > 0) {
        let sx = 0;
        let sy = 0;
        for (const p of rf.projectiles) {
          sx += simToWorldX(p.x);
          sy += simToWorldY(p.y);
        }
        const cx = sx / rf.projectiles.length;
        const cy = Math.max(18, sy / rf.projectiles.length);
        this.desiredCamTarget.set(cx * 0.78, cy * 0.85, 0);
        this.desiredCamPos.set(cx * 0.55, cy + 16, 86);
      } else if (opts.replayKillPos) {
        const kx = simToWorldX(opts.replayKillPos.x);
        const ky = simToWorldY(opts.replayKillPos.y);
        this.desiredCamTarget.set(kx * 0.8, Math.max(16, ky), 0);
        this.desiredCamPos.set(kx * 0.5, Math.max(26, ky + 14), 76);
      }
    } else if (projectiles.length > 0 && !opts.reducedMotion) {
      let sx = 0;
      let sy = 0;
      for (const p of projectiles) {
        sx += simToWorldX(p.x);
        sy += simToWorldY(p.y);
      }
      const cx = sx / projectiles.length;
      const cy = Math.max(22, sy / projectiles.length);
      const heightZoom = Math.max(0, (cy - 55) * 0.75);
      this.desiredCamTarget.set(cx * 0.45, Math.min(62, cy * 0.75 + 14), 0);
      this.desiredCamPos.set(cx * 0.35, 52 + heightZoom * 0.45, 134 + heightZoom);
    } else if (opts.activePlayerId !== null && !opts.reducedMotion) {
      const activeTank = tanks.find((t) => t.playerId === opts.activePlayerId && t.alive);
      if (activeTank) {
        const tx = simToWorldX(activeTank.x);
        const ty = simToWorldY(activeTank.y);
        this.desiredCamTarget.set(tx * 0.16, 38 + (ty - 40) * 0.15, 0);
        this.desiredCamPos.set(tx * 0.14, 54, 146);
      }
    }

    const damp = opts.reducedMotion ? 1.0 : Math.min(1, dt * 4.2);
    this.camPos.lerp(this.desiredCamPos, damp);
    this.camTarget.lerp(this.desiredCamTarget, damp);

    let shakeX = 0;
    let shakeY = 0;
    if (screenShake > 0.2 && !opts.reducedMotion) {
      const amp = Math.min(3.5, screenShake * 0.22);
      shakeX = (Math.random() - 0.5) * amp;
      shakeY = (Math.random() - 0.5) * amp;
    }

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.lookAt(this.camTarget);
  }

  getCameraFocusSimX(): number {
    return this.camTarget.x / WORLD_SCALE + PLAYFIELD_WIDTH / 2;
  }

  projectToScreen(simX: number, simY: number, zOffset = 0): { x: number; y: number; visible: boolean } {
    const vec = new THREE.Vector3(simToWorldX(simX), simToWorldY(simY), zOffset);
    vec.project(this.camera);
    const visible = vec.z < 1 && vec.z > -1;
    return {
      x: (vec.x * 0.5 + 0.5) * this.width,
      y: (-vec.y * 0.5 + 0.5) * this.height,
      visible,
    };
  }

  screenToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.combatPlane, hit)) return null;
    return {
      x: hit.x / WORLD_SCALE + PLAYFIELD_WIDTH / 2,
      y: PLAYFIELD_HEIGHT - hit.y / WORLD_SCALE,
    };
  }

  render(
    dt: number,
    terrain: Terrain,
    wallMode: ActiveWallMode,
    wind: number,
    players: PlayerState[],
    tanks: TankState[],
    projectiles: Projectile[],
    explosions: ExplosionEffect[],
    beams: RailgunBeam[],
    napalm: NapalmParticle[],
    tracerArcs: TracerArc[],
    screenShake: number,
    opts: RenderOptions,
  ): void {
    this.elapsed += dt;

    if (terrain.type !== this.currentBiome) {
      this.applyBiome(terrain.type);
    }
    if (wallMode !== this.currentWallMode) {
      this.applyWallVisual(wallMode);
    }

    // Sync Terrain (live or replay snapshot)
    if (opts.isReplay && opts.replayFrame) {
      const cellsToShow = opts.replayFrame.terrainCells ?? null;
      if (cellsToShow && cellsToShow !== this.lastReplayTerrainRef) {
        this.lastReplayTerrainRef = cellsToShow;
        this.syncTerrainMeshes(cellsToShow, terrain.type);
      }
    } else {
      if (this.lastReplayTerrainRef !== null) {
        this.lastReplayTerrainRef = null;
        terrain.dirty = true;
      }
      if (terrain.dirty) {
        this.syncTerrainMeshes(terrain.cells, terrain.type);
        terrain.dirty = false;
      }
    }

    // Animate PBR Water on Islands
    this.waterMesh.visible = terrain.hasWater;
    if (terrain.hasWater) {
      this.waterMesh.position.set(0, simToWorldY(terrain.waterLevel), 0);
      const posAttr = this.waterGeom.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vz = posAttr.getZ(i);
        const wave =
          Math.sin(vx * 0.16 + this.elapsed * 2.2) * 0.35 +
          Math.cos(vz * 0.25 + this.elapsed * 1.6) * 0.2;
        posAttr.setY(i, this.waterBaseY[i] + wave);
      }
      posAttr.needsUpdate = true;
      this.waterGeom.computeVertexNormals();
    }

    // Choose live or replay entity lists
    const activeProjectiles = opts.isReplay && opts.replayFrame ? opts.replayFrame.projectiles : projectiles;
    const activeExplosions = opts.isReplay && opts.replayFrame ? opts.replayFrame.explosions : explosions;
    const activeBeams = opts.isReplay && opts.replayFrame ? opts.replayFrame.beams : beams;
    const activeNapalm = opts.isReplay && opts.replayFrame ? opts.replayFrame.napalm : napalm;

    // Sync Tanks
    const activeTankIds = new Set<number>();
    const tankSource = opts.isReplay && opts.replayFrame ? opts.replayFrame.tanks : tanks;

    for (const t of tankSource) {
      activeTankIds.add(t.playerId);
      const rig = this.getOrCreateTankRig(t.playerId);
      rig.root.visible = t.alive;
      if (!t.alive) continue;

      const player = players[t.playerId];
      const colorHex = getPlayerDisplayColor(
        t.playerId,
        player?.color ?? '#FF4D5A',
        opts.colorblindMode,
      );
      rig.hullMat.color.set(colorHex);
      rig.accentMat.color.set(colorHex);
      rig.accentMat.emissive.set(colorHex);

      rig.root.position.set(simToWorldX(t.x), simToWorldY(t.y), 0);
      rig.barrelPivot.rotation.z = (t.angle * Math.PI) / 180;

      const isCurrentTurn =
        !opts.isReplay && opts.phase === 'aiming' && opts.activePlayerId === t.playerId;
      rig.turnRing.visible = isCurrentTurn;
      if (isCurrentTurn) {
        const pulse = 1 + Math.sin(this.elapsed * 5) * 0.08;
        rig.turnRing.scale.setScalar(pulse);
      }

      // Shield dome
      const shieldType =
        'shieldType' in t ? t.shieldType : t.shield ? t.shield.type : null;
      rig.shieldMesh.visible = shieldType !== null;
      if (shieldType !== null) {
        const isDeflector = shieldType === 'shield_deflector';
        rig.shieldMat.color.setHex(
          isDeflector
            ? 0xe879f9
            : shieldType === 'shield_heavy'
              ? 0xfacc15
              : shieldType === 'shield_medium'
                ? 0x38bdf8
                : 0x67e8f9,
        );
        rig.shieldMat.emissive.copy(rig.shieldMat.color);
        rig.shieldMat.opacity = 0.24 + Math.sin(this.elapsed * 4.5) * 0.06;
      }

      rig.chuteGroup.visible = t.parachuteDeployed;
    }

    for (const [pid, rig] of this.tankRigs.entries()) {
      if (!activeTankIds.has(pid)) {
        rig.root.visible = false;
      }
    }

    // Sync Projectiles & Trails
    const activeProjIds = new Set<number>();
    for (const p of activeProjectiles) {
      activeProjIds.add(p.id);
      let mesh = this.projectileMeshes.get(p.id);
      if (!mesh) {
        const def = WEAPONS[p.weaponId];
        const radius = p.weaponId === 'nuke' ? 0.9 : p.weaponId === 'mini_nuke' ? 0.7 : 0.48;
        const mat = new THREE.MeshStandardMaterial({
          color: def.color,
          emissive: def.color,
          emissiveIntensity: 1.6,
          roughness: 0.2,
          metalness: 0.6,
        });
        mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), mat);
        this.scene.add(mesh);
        this.projectileMeshes.set(p.id, mesh);
      }
      mesh.position.set(simToWorldX(p.x), simToWorldY(p.y), 0);

      // Trail ribbon line
      let line = this.trailLines.get(p.id);
      if (!line) {
        const lMat = new THREE.LineBasicMaterial({
          color: WEAPONS[p.weaponId].color,
          transparent: true,
          opacity: 0.75,
        });
        line = new THREE.Line(new THREE.BufferGeometry(), lMat);
        this.scene.add(line);
        this.trailLines.set(p.id, line);
      }
      const pts = p.trail.map((pt) => new THREE.Vector3(simToWorldX(pt.x), simToWorldY(pt.y), 0));
      line.geometry.dispose();
      line.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    }

    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!activeProjIds.has(id)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.projectileMeshes.delete(id);
      }
    }
    for (const [id, line] of this.trailLines.entries()) {
      if (!activeProjIds.has(id)) {
        this.scene.remove(line);
        line.geometry.dispose();
        (line.material as THREE.Material).dispose();
        this.trailLines.delete(id);
      }
    }

    // Spawn particles & dynamic point lights for explosions
    for (const pl of this.blastLights) pl.visible = false;
    activeExplosions.forEach((exp, idx) => {
      if (!this.seenExplosions.has(exp)) {
        this.seenExplosions.add(exp);
        this.spawnExplosionParticles(exp);
      }
      if (idx < this.blastLights.length && !exp.isDirt) {
        const pl = this.blastLights[idx];
        const frac = 1 - exp.age / Math.max(0.01, exp.duration);
        pl.visible = true;
        pl.position.set(simToWorldX(exp.x), simToWorldY(exp.y), 6);
        pl.color.set(exp.color);
        pl.intensity = frac * (45 + exp.maxRadius * 2.2);
      }
    });

    // Railgun Beams
    for (const bm of this.beamMeshes) {
      this.scene.remove(bm);
      bm.geometry.dispose();
      (bm.material as THREE.Material).dispose();
    }
    this.beamMeshes.length = 0;

    for (const b of activeBeams) {
      const p1 = new THREE.Vector3(simToWorldX(b.x1), simToWorldY(b.y1), 0);
      const p2 = new THREE.Vector3(simToWorldX(b.x2), simToWorldY(b.y2), 0);
      const len = p1.distanceTo(p2);
      if (len < 0.1) continue;
      const frac = 1 - b.age / Math.max(0.01, b.duration);
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35 * frac, 0.35 * frac, len, 8),
        new THREE.MeshBasicMaterial({
          color: 0x38f8ff,
          transparent: true,
          opacity: frac,
        }),
      );
      cyl.position.copy(p1).add(p2).multiplyScalar(0.5);
      cyl.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        p2.clone().sub(p1).normalize(),
      );
      this.scene.add(cyl);
      this.beamMeshes.push(cyl);
    }

    // Tracer Arc
    if (!opts.isReplay && tracerArcs.length > 0) {
      const latest = tracerArcs[tracerArcs.length - 1];
      const pts = latest.points.map((pt) => new THREE.Vector3(simToWorldX(pt.x), simToWorldY(pt.y), 0.6));
      this.tracerLine.geometry.dispose();
      this.tracerLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      this.tracerLine.computeLineDistances();
      this.tracerLine.visible = true;
    } else {
      this.tracerLine.visible = false;
    }

    // Subtle Muzzle Aim Vector Line for Active Human Tank
    const activeTank =
      !opts.isReplay && opts.phase === 'aiming' && opts.activePlayerId !== null
        ? tanks.find((t) => t.playerId === opts.activePlayerId && t.alive)
        : null;
    if (activeTank && players[activeTank.playerId]?.type === 'human') {
      const rad = (activeTank.angle * Math.PI) / 180;
      const len = (10 + activeTank.power * 0.28) * WORLD_SCALE;
      const sx = simToWorldX(activeTank.x);
      const sy = simToWorldY(activeTank.y - 5);
      const pts = [
        new THREE.Vector3(sx, sy, 0.8),
        new THREE.Vector3(sx + Math.cos(rad) * len, sy + Math.sin(rad) * len, 0.8),
      ];
      this.aimPreviewLine.geometry.dispose();
      this.aimPreviewLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      this.aimPreviewLine.visible = true;
    } else {
      this.aimPreviewLine.visible = false;
    }

    // Step particles & camera
    this.stepParticles(dt, wind, activeNapalm);
    this.updateCamera(
      dt,
      tanks,
      opts.isReplay ? [] : projectiles,
      opts.isReplay && opts.replayFrame ? opts.replayFrame.screenShake : screenShake,
      opts,
    );

    // Render with Post-Processing (Bloom + ACES) or Direct WebGL2
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    this.envRT?.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
  }
}
