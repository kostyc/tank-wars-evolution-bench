import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { WORLD_H, WORLD_W } from "../sim/constants.js";
import { isSolid, surfaceY } from "../sim/terrain.js";
import { DEPTH, SCALE, simToWorld } from "./coords.js";

const QUALITY = {
  low: { shadows: false, bloom: false, dof: false, particles: 80, pixel: 1, segs: 96, shadowSize: 512 },
  medium: { shadows: true, bloom: true, dof: false, particles: 180, pixel: 1.5, segs: 160, shadowSize: 1024 },
  high: { shadows: true, bloom: true, dof: true, particles: 280, pixel: 2, segs: 220, shadowSize: 2048 },
};

function hash2(x, z) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

export function createScene(canvas, settings) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x9ec4e0, 0.008);
  scene.background = new THREE.Color(0x6ea4d4);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 220);
    camera.position.set(0, 16, 32);

  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3a2a18, 0.72);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d0, 2.05);
  sun.position.set(-14, 26, 18);
  sun.castShadow = true;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 80;
  sun.shadow.camera.left = -36;
  sun.shadow.camera.right = 36;
  sun.shadow.camera.top = 24;
  sun.shadow.camera.bottom = -16;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x88aacc, 0.28);
  fill.position.set(12, 8, -10);
  scene.add(fill);

  const skyGeo = new THREE.SphereGeometry(90, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      top: { value: new THREE.Color(0x4d86c4) },
      bot: { value: new THREE.Color(0xd7e6f2) },
    },
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "varying vec3 vP; uniform vec3 top; uniform vec3 bot; void main(){ float h = clamp(normalize(vP).y * 0.5 + 0.5, 0.0, 1.0); gl_FragColor = vec4(mix(bot, top, pow(h, 0.85)), 1.0); }",
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 80),
    new THREE.MeshStandardMaterial({ color: 0x2c3a28, roughness: 0.95, metalness: 0.02 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -1.65;
  apron.receiveShadow = true;
  scene.add(apron);

  const groundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.04,
    flatShading: false,
  });
  const dirtMat = new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 0.92, metalness: 0.02 });
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d6f9a,
    roughness: 0.12,
    metalness: 0.05,
    transmission: 0.35,
    transparent: true,
    opacity: 0.78,
  });

  let terrainMesh = null;
  let skirtMesh = null;
  let waterMesh = null;
  let terrainStamp = "";

  const tankRoot = new THREE.Group();
  scene.add(tankRoot);
  const tanks = [];
  const projRoot = new THREE.Group();
  scene.add(projRoot);
  const fireRoot = new THREE.Group();
  scene.add(fireRoot);

  const particles = [];
  const pGeo = new THREE.SphereGeometry(0.08, 6, 6);
  const boomLight = new THREE.PointLight(0xffaa55, 0, 18, 2);
  scene.add(boomLight);

  const cam = {
    mode: "overview",
    target: new THREE.Vector3(0, 8, 0),
    pos: new THREE.Vector3(0, 14, 28),
    shake: 0,
    zoom: 1,
  };

  let composer = null;
  let bloom = null;
  let bokeh = null;
  let q = QUALITY.medium;

  function applyQuality(name) {
    q = QUALITY[name] || QUALITY.medium;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixel));
    renderer.shadowMap.enabled = q.shadows;
    sun.castShadow = q.shadows;
    sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    if (q.bloom) {
      bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.42, 0.55, 0.82);
      composer.addPass(bloom);
    } else bloom = null;
    if (q.dof) {
      bokeh = new BokehPass(scene, camera, { focus: 22, aperture: 0.00018, maxblur: 0.008 });
      composer.addPass(bokeh);
    } else bokeh = null;
    composer.addPass(new OutputPass());
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    if (composer) composer.setSize(w, h);
  }

  function colorForTerrain(type, y, slope) {
    if (type === "mountains") {
      if (y < 90) return new THREE.Color(0.78, 0.8, 0.84);
      return new THREE.Color(0.38, 0.4, 0.36);
    }
    if (type === "canyons") return new THREE.Color(0.55, 0.32, 0.2);
    if (type === "islands") return new THREE.Color(0.28, 0.46, 0.22);
    const g = 0.22 + (1 - Math.min(1, Math.abs(slope) * 0.08)) * 0.18;
    return new THREE.Color(0.2, 0.28 + g, 0.12);
  }

  function rebuildTerrain(terrain) {
    if (terrainMesh) {
      scene.remove(terrainMesh);
      terrainMesh.geometry.dispose();
    }
    if (skirtMesh) {
      scene.remove(skirtMesh);
      skirtMesh.geometry.dispose();
    }
    if (waterMesh) {
      scene.remove(waterMesh);
      waterMesh.geometry.dispose();
      waterMesh = null;
    }
    const nx = q.segs;
    const nz = Math.max(12, Math.round(q.segs / 6));
    const geo = new THREE.PlaneGeometry(WORLD_W * SCALE, DEPTH, nx, nz);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = [];
    const tops = [];
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const sx = wx / SCALE + WORLD_W / 2;
      const sy = surfaceY(terrain, sx);
      const n = hash2(sx * 0.07, wz * 1.7) * 0.22;
      const ridge = Math.sin(wz * 1.15 + sx * 0.025) * 0.28;
      const wy = (WORLD_H - sy) * SCALE + n + ridge * (0.35 + Math.abs(wz) / DEPTH);
      pos.setY(i, wy);
      tops.push(wy);
      const slope = surfaceY(terrain, sx + 2) - surfaceY(terrain, sx - 2);
      const c = colorForTerrain(terrain.type, sy, slope);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    terrainMesh = new THREE.Mesh(geo, groundMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = true;
    scene.add(terrainMesh);

    const skirtPos = [];
    const skirtIdx = [];
    const baseY = -1.6;
    const zF = DEPTH * 0.5;
    const zB = -DEPTH * 0.5;
    let vi = 0;
    const pushQuad = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) => {
      skirtPos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
      skirtIdx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      vi += 4;
    };
    for (let i = 0; i < nx; i++) {
      const x0 = -((WORLD_W * SCALE) / 2) + (i / nx) * WORLD_W * SCALE;
      const x1 = -((WORLD_W * SCALE) / 2) + ((i + 1) / nx) * WORLD_W * SCALE;
      const s0 = surfaceY(terrain, x0 / SCALE + WORLD_W / 2);
      const s1 = surfaceY(terrain, x1 / SCALE + WORLD_W / 2);
      const y0 = (WORLD_H - s0) * SCALE;
      const y1 = (WORLD_H - s1) * SCALE;
      pushQuad(x0, y0, zF, x1, y1, zF, x1, baseY, zF, x0, baseY, zF);
      pushQuad(x1, y1, zB, x0, y0, zB, x0, baseY, zB, x1, baseY, zB);
    }
    const skirt = new THREE.BufferGeometry();
    skirt.setAttribute("position", new THREE.Float32BufferAttribute(skirtPos, 3));
    skirt.setIndex(skirtIdx);
    skirt.computeVertexNormals();
    skirtMesh = new THREE.Mesh(skirt, dirtMat);
    skirtMesh.receiveShadow = true;
    skirtMesh.castShadow = true;
    scene.add(skirtMesh);

    if (terrain.waterline != null) {
      const wy = (WORLD_H - terrain.waterline) * SCALE;
      waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_W * SCALE + 2, DEPTH + 1.4), waterMat);
      waterMesh.rotation.x = -Math.PI / 2;
      waterMesh.position.y = wy;
      scene.add(waterMesh);
    }
    terrainStamp = stampTerrain(terrain);
  }

  function stampTerrain(terrain) {
    let h = terrain.solid.length;
    for (let x = 0; x < terrain.w; x += 4) h = (h * 33 + surfaceY(terrain, x)) | 0;
    return String(h);
  }

  function makeTank(color) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.38 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, metalness: 0.7, roughness: 0.32 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.38, 0.72), bodyMat);
    hull.position.y = 0.28;
    hull.castShadow = true;
    const trackL = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.22, 0.16), dark);
    trackL.position.set(0, 0.12, 0.38);
    const trackR = trackL.clone();
    trackR.position.z = -0.38;
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.22, 12), bodyMat);
    turret.position.y = 0.56;
    turret.castShadow = true;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.85, 8), dark);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.42, 0.58, 0);
    barrel.name = "barrel";
    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(0.78, 16, 12),
      new THREE.MeshPhysicalMaterial({ color: 0x88ddff, transparent: true, opacity: 0.22, roughness: 0.1, metalness: 0.1 }),
    );
    shield.position.y = 0.4;
    shield.visible = false;
    shield.name = "shield";
    g.add(hull, trackL, trackR, turret, barrel, shield);
    g.scale.setScalar(1.25);
    g.userData.bodyMat = bodyMat;
    return g;
  }

  function syncTanks(state, palette) {
    while (tanks.length < state.tanks.length) {
      const mesh = makeTank(palette[tanks.length] || "#cccccc");
      tankRoot.add(mesh);
      tanks.push(mesh);
    }
    while (tanks.length > state.tanks.length) {
      const mesh = tanks.pop();
      tankRoot.remove(mesh);
    }
    state.tanks.forEach((t, i) => {
      const mesh = tanks[i];
      mesh.visible = t.alive;
      const w = simToWorld(t.x, t.y, 0);
      mesh.position.set(w.x, w.y, 0);
      mesh.userData.bodyMat.color.set(palette[i] || t.color);
      const barrel = mesh.getObjectByName("barrel");
      const rad = (t.angle * Math.PI) / 180;
      barrel.rotation.z = Math.PI / 2 - rad;
      barrel.position.set(Math.cos(rad) * 0.42, 0.58 + Math.sin(rad) * 0.18, 0);
      const shield = mesh.getObjectByName("shield");
      shield.visible = !!t.activeShield;
    });
  }

  function syncProjectiles(state) {
    while (projRoot.children.length) projRoot.remove(projRoot.children[0]);
    for (const p of state.projectiles) {
      const w = simToWorld(p.x, p.y, 0);
      const mat = new THREE.MeshStandardMaterial({
        color: p.tracer ? 0x88ffee : 0xffcc66,
        emissive: p.tracer ? 0x226655 : 0xaa5500,
        emissiveIntensity: 1.4,
        roughness: 0.3,
        metalness: 0.4,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(p.weaponId === "nuke" ? 0.16 : 0.09, 10, 8), mat);
      mesh.position.set(w.x, w.y, 0);
      projRoot.add(mesh);
    }
  }

  function syncFires(state) {
    while (fireRoot.children.length) fireRoot.remove(fireRoot.children[0]);
    for (const f of state.fires) {
      const w = simToWorld(f.x, f.y, 0);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 6, 6),
        new THREE.MeshStandardMaterial({ color: 0xff6622, emissive: 0xff3300, emissiveIntensity: 2.2, roughness: 0.5 }),
      );
      mesh.position.set(w.x, w.y + 0.1, (hash2(f.x, f.life) - 0.5) * 0.6);
      fireRoot.add(mesh);
    }
  }

  function burst(x, y, radius, kind) {
    const w = simToWorld(x, y, 0);
    const count = Math.min(q.particles, 12 + Math.floor(radius * 1.4));
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        pGeo,
        new THREE.MeshStandardMaterial({
          color: kind === "dirt" ? 0x8a6238 : kind === "smoke" ? 0x555555 : 0xffaa44,
          emissive: kind === "fire" || kind === "blast" ? 0xff5500 : 0x000000,
          emissiveIntensity: kind === "blast" ? 1.6 : 0,
          transparent: true,
          opacity: 0.9,
          roughness: 0.7,
        }),
      );
      mesh.position.set(w.x, w.y, (Math.random() - 0.5) * 0.8);
      scene.add(mesh);
      particles.push({
        mesh,
        vx: (Math.random() - 0.5) * (kind === "dirt" ? 2.2 : 4.5),
        vy: Math.random() * (kind === "smoke" ? 1.6 : 3.8),
        vz: (Math.random() - 0.5) * 2.4,
        life: 0.5 + Math.random() * 0.7,
        kind,
      });
    }
    if (kind === "blast" || kind === "nuke") {
      boomLight.position.set(w.x, w.y + 0.6, 0.4);
      boomLight.intensity = kind === "nuke" ? 18 : 8;
      cam.shake = Math.max(cam.shake, kind === "nuke" ? 0.55 : 0.22);
    }
  }

  function stepParticles(dt) {
    boomLight.intensity *= Math.pow(0.04, dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.vy -= 4.2 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.material.opacity = Math.max(0, p.life);
      p.mesh.scale.setScalar(1 + (1 - p.life) * 1.8);
      if (p.life <= 0) {
        scene.remove(p.mesh);
        p.mesh.material.dispose();
        particles.splice(i, 1);
      }
    }
  }

  function followShot(state) {
    if (!state.projectiles.length) return null;
    const p = state.projectiles[0];
    return simToWorld(p.x, p.y, 0);
  }

  function updateCamera(dt, state, reduced) {
    const look = new THREE.Vector3(0, 6.2, 0);
    let dest = new THREE.Vector3(0, 12.5, 28);
    if (state && cam.mode === "follow") {
      const f = followShot(state);
      if (f) {
        look.set(f.x, f.y, 0);
        dest.set(f.x - 2.4, f.y + 2.2, 9.5);
      }
    } else if (state && cam.mode === "impact") {
      dest.set(cam.target.x, cam.target.y + 3.2, 11);
      look.copy(cam.target);
    } else if (state) {
      const live = state.tanks.filter((t) => t.alive);
      if (live.length) {
        const cx = live.reduce((s, t) => s + t.x, 0) / live.length;
        const w = simToWorld(cx, 220, 0);
        look.set(w.x * 0.35, 6.4, 0);
        dest.set(w.x * 0.2, 12.8, 28);
      }
    }
    const k = reduced ? 1 : 1 - Math.pow(0.001, dt);
    cam.pos.lerp(dest, k);
    cam.target.lerp(look, k);
    let sx = 0;
    let sy = 0;
    if (!reduced && cam.shake > 0) {
      sx = (Math.random() - 0.5) * cam.shake;
      sy = (Math.random() - 0.5) * cam.shake;
      cam.shake *= Math.pow(0.08, dt);
    }
    camera.position.set(cam.pos.x + sx, cam.pos.y + sy, cam.pos.z);
    camera.lookAt(cam.target);
    if (bokeh) bokeh.uniforms.focus.value = camera.position.distanceTo(cam.target);
  }

  function render(dt, view) {
    const { state, palette, reduced } = view;
    if (state && state.terrain) {
      const stamp = stampTerrain(state.terrain);
      if (!terrainMesh || stamp !== terrainStamp) rebuildTerrain(state.terrain);
      syncTanks(state, palette);
      syncProjectiles(state);
      syncFires(state);
    }
    stepParticles(dt);
    updateCamera(dt, state, reduced);
    if (composer && (q.bloom || q.dof)) composer.render();
    else renderer.render(scene, camera);
  }

  applyQuality(settings.quality || "medium");
  resize();

  return {
    renderer,
    camera,
    scene,
    cam,
    resize,
    render,
    burst,
    applyQuality,
    setCamMode(mode, target) {
      cam.mode = mode;
      if (target) cam.target.copy(target);
    },
    worldOf: simToWorld,
    dispose() {
      renderer.dispose();
    },
  };
}

export { QUALITY };
void isSolid;
