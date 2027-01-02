import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import {
  GAME_HEIGHT,
  GAME_WIDTH,
  TANK_HEIGHT,
  TANK_WIDTH,
} from "../core/constants.js";
import type { GameEngine } from "../core/game-engine.js";
import type { Tank } from "../core/types.js";
import type { GraphicsQuality, PresentationSettings } from "./accessibility.js";
import { ParticleFx } from "./particle-fx.js";
import { TerrainMesh } from "./terrain-mesh.js";

export function gameToWorld(x: number, yDown: number): THREE.Vector3 {
  return new THREE.Vector3(x, GAME_HEIGHT - yDown, 0);
}

interface TankVisual {
  group: THREE.Group;
  body: THREE.Mesh;
  barrel: THREE.Mesh;
  shield: THREE.Mesh;
}

interface KillReplay {
  points: THREE.Vector3[];
  timer: number;
}

export class ModernRenderer {
  canvas: HTMLCanvasElement;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  terrainMesh: TerrainMesh;
  particles: ParticleFx;
  tankVisuals: Map<number, TankVisual> = new Map();
  projectileMesh: THREE.InstancedMesh;
  napalmMeshes: THREE.Mesh[] = [];
  presentation: PresentationSettings;
  shake = 0;
  flash = 0;
  killReplay: KillReplay | null = null;
  private renderer: THREE.WebGLRenderer;
  private light: THREE.DirectionalLight;
  private ambient: THREE.AmbientLight;
  private clock = 0;
  private camTarget = new THREE.Vector3(GAME_WIDTH / 2, GAME_HEIGHT / 2, 0);
  private followShell: { x: number; y: number } | null = null;

  constructor(canvas: HTMLCanvasElement, presentation: PresentationSettings) {
    this.canvas = canvas;
    this.presentation = presentation;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a1020);
    this.scene.fog = new THREE.FogExp2(0x0a1020, 0.0012);

    this.camera = new THREE.PerspectiveCamera(42, 1, 1, 4000);
    this.camera.position.set(GAME_WIDTH / 2, GAME_HEIGHT * 0.45, 420);
    this.camera.lookAt(this.camTarget);

    this.ambient = new THREE.AmbientLight(0x6070a0, 0.55);
    this.scene.add(this.ambient);
    this.light = new THREE.DirectionalLight(0xfff5e6, 1.35);
    this.light.position.set(200, 500, 280);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 1024);
    this.light.shadow.camera.left = -400;
    this.light.shadow.camera.right = GAME_WIDTH + 400;
    this.light.shadow.camera.top = 400;
    this.light.shadow.camera.bottom = -200;
    this.scene.add(this.light);

    const rim = new THREE.DirectionalLight(0x4488ff, 0.35);
    rim.position.set(-300, 200, -200);
    this.scene.add(rim);

    this.terrainMesh = new TerrainMesh();
    this.scene.add(this.terrainMesh.mesh);

    const projGeo = new THREE.SphereGeometry(1.8, 8, 8);
    const projMat = new THREE.MeshStandardMaterial({
      color: 0xffdd88,
      emissive: 0xff8833,
      emissiveIntensity: 0.8,
      metalness: 0.4,
      roughness: 0.3,
    });
    this.projectileMesh = new THREE.InstancedMesh(projGeo, projMat, 64);
    this.projectileMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.projectileMesh);

    this.particles = new ParticleFx(this.scene);

    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(GAME_WIDTH, GAME_HEIGHT),
      0.45,
      0.35,
      0.92,
    );
    const outputPass = new OutputPass();
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);

    this.applyQuality(presentation.graphicsQuality);
    this.resize();
  }

  setPresentation(p: PresentationSettings): void {
    this.presentation = p;
    this.applyQuality(p.graphicsQuality);
  }

  applyQuality(q: GraphicsQuality): void {
    this.particles.setQuality(q);
    const shadows = q !== "low";
    this.light.castShadow = shadows;
    this.renderer.shadowMap.enabled = shadows;
    if (q === "low") {
      this.bloomPass.enabled = false;
      this.composer.passes[1].enabled = false;
    } else {
      this.bloomPass.enabled = true;
      this.composer.passes[1].enabled = true;
      this.bloomPass.strength = q === "high" ? 0.65 : 0.42;
    }
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  recordKillShot(engine: GameEngine): void {
    if (this.presentation.reducedMotion) return;
    const pts = engine.projectiles.map((p) => gameToWorld(p.x, p.y));
    if (pts.length) {
      this.killReplay = { points: pts, timer: 2.5 };
    }
  }

  private ensureTankVisual(t: Tank): TankVisual {
    let v = this.tankVisuals.get(t.id);
    if (v) return v;
    const group = new THREE.Group();
    const bodyGeo = new THREE.BoxGeometry(TANK_WIDTH + 2, TANK_HEIGHT, 10);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(t.color),
      metalness: 0.55,
      roughness: 0.35,
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
  const barrelGeo = new THREE.CylinderGeometry(1.2, 1.4, 14, 8);
    barrelGeo.rotateZ(Math.PI / 2);
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x999999, metalness: 0.8, roughness: 0.25 });
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.position.set(8, TANK_HEIGHT / 2, 0);
    const shieldGeo = new THREE.BoxGeometry(TANK_WIDTH + 8, TANK_HEIGHT + 6, 12);
    const shieldMat = new THREE.MeshPhysicalMaterial({
      color: 0x66ccff,
      metalness: 0.2,
      roughness: 0.1,
      transmission: 0.5,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    });
    const shield = new THREE.Mesh(shieldGeo, shieldMat);
    shield.visible = false;
    group.add(body, barrel, shield);
    this.scene.add(group);
    v = { group, body, barrel, shield };
    this.tankVisuals.set(t.id, v);
    return v;
  }

  update(dt: number, engine: GameEngine): void {
    this.clock += dt;
    this.terrainMesh.sync(engine.terrain);
    this.particles.update(dt);

    for (const t of engine.tanks) {
      if (!t.alive) {
        const v = this.tankVisuals.get(t.id);
        if (v) v.group.visible = false;
        continue;
      }
      const v = this.ensureTankVisual(t);
      v.group.visible = true;
      const p = gameToWorld(t.x, t.y);
      v.group.position.copy(p);
      v.group.position.z = 2;
      const rad = (t.angle * Math.PI) / 180;
      v.barrel.rotation.y = -rad + Math.PI / 2;
      v.barrel.position.set(Math.cos(rad) * 6, TANK_HEIGHT / 2 + Math.sin(rad) * 2, 0);
      (v.body.material as THREE.MeshStandardMaterial).color.set(t.color);
      v.shield.visible = !!t.activeShield;
    }

    const m = new THREE.Matrix4();
    let count = 0;
    this.followShell = null;
    for (const p of engine.projectiles) {
      if (count >= 64) break;
      const pos = gameToWorld(p.x, p.y);
      m.makeTranslation(pos.x, pos.y, pos.z + 4);
      this.projectileMesh.setMatrixAt(count, m);
      if (!p.tracer) this.followShell = { x: p.x, y: p.y };
      count++;
    }
    this.projectileMesh.count = count;
    this.projectileMesh.instanceMatrix.needsUpdate = true;

    while (this.napalmMeshes.length > engine.napalm.length) {
      const rm = this.napalmMeshes.pop()!;
      this.scene.remove(rm);
      rm.geometry.dispose();
      (rm.material as THREE.Material).dispose();
    }
    while (this.napalmMeshes.length < engine.napalm.length) {
      const geo = new THREE.SphereGeometry(4, 6, 6);
      const mat = new THREE.MeshBasicMaterial({ color: 0xff4400 });
      const mesh = new THREE.Mesh(geo, mat);
      this.scene.add(mesh);
      this.napalmMeshes.push(mesh);
    }
    engine.napalm.forEach((n, i) => {
      const pos = gameToWorld(n.x, n.y);
      this.napalmMeshes[i].position.copy(pos);
      this.napalmMeshes[i].position.z = 3;
    });

    const events = engine.events.splice(0);
    for (const e of events) {
      const scale = e.kind.includes("Nuke") ? 35 : e.kind.includes("Mini") ? 22 : 14;
      this.particles.spawnExplosion(e.x, e.y, scale, e.nukeFlash === true);
      if (e.nukeFlash) {
        this.flash = 6;
        this.shake = this.presentation.reducedMotion ? 0 : 18;
      } else if (scale > 16) {
        this.shake = this.presentation.reducedMotion ? 0 : 6;
      }
    }

    if (engine.phase === "firing" && this.followShell) {
      const w = gameToWorld(this.followShell.x, this.followShell.y);
      this.camTarget.lerp(w, 0.12);
    } else {
      const ct = engine.currentTank();
      if (ct.alive) {
        const w = gameToWorld(ct.x, ct.y);
        this.camTarget.lerp(w, 0.06);
      }
    }

    if (this.killReplay) {
      this.killReplay.timer -= dt;
      if (this.killReplay.timer <= 0) this.killReplay = null;
    }

    const shakeAmt = this.shake * 0.02;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 30);
    const sx = (Math.random() - 0.5) * shakeAmt;
    const sy = (Math.random() - 0.5) * shakeAmt;
    this.camera.position.x = GAME_WIDTH / 2 + sx + (this.camTarget.x - GAME_WIDTH / 2) * 0.15;
    this.camera.position.y = GAME_HEIGHT * 0.45 + sy + (this.camTarget.y - GAME_HEIGHT / 2) * 0.1;
    this.camera.lookAt(this.camTarget);
  }

  draw(_engine: GameEngine, _helpOpen: boolean, _pause: boolean): void {
    if (this.flash > 0) {
      this.renderer.setClearColor(0xffffff);
      this.flash--;
    } else {
      this.renderer.setClearColor(0x0a1020);
    }
    this.composer.render();
  }

  dispose(): void {
    this.terrainMesh.dispose();
    this.renderer.dispose();
  }
}