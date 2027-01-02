import * as THREE from 'three';
import { WORLD } from '../core/config.js';
import { noiseTexture, makeNoise2 } from './noise.js';

export const FRONT = 46, BACK = -150;

const v3 = (a) => new THREE.Vector3(...a);

const COMMON = /* glsl */`
uniform sampler2D tNoise;
uniform vec3 cGrass, cGrass2, cRock, cSoil, cSoil2, cSand;
uniform float uSnow, uStrata, uWater, uGlow;
varying vec3 vWPos;
varying vec3 vWNrm;
varying float vScar;
vec3 strata(vec3 p){
  float n = texture2D(tNoise, p.xy*0.004 + p.z*0.001).r;
  float band = sin((p.y + n*60.0)*0.09)*0.5+0.5;
  float fine = texture2D(tNoise, vec2(p.x*0.002, p.y*0.03)).g;
  return mix(cSoil, cSoil2, clamp(mix(n, band*0.7+fine*0.5, uStrata), 0.0, 1.0));
}
`;

function inject(mat, uniforms, colorBody, extra = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float scar;\nvarying vec3 vWPos; varying vec3 vWNrm; varying float vScar;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWPos=(modelMatrix*vec4(transformed,1.0)).xyz; vWNrm=normalize(mat3(modelMatrix)*objectNormal); vScar=scar;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${extra.decl || ''}`)
      .replace('#include <color_fragment>', `float tRough=0.9; vec3 tBump=vec3(0.0); vec3 tEmit=vec3(0.0);\n${colorBody}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=tRough;`)
      .replace('#include <normal_fragment_maps>', `normal=normalize(normal+(viewMatrix*vec4(tBump,0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance+=tEmit;`);
  };
  mat.customProgramCacheKey = () => extra.key;
  return mat;
}

export function terrainUniforms(theme, water) {
  return {
    tNoise: { value: noiseTexture() },
    cGrass: { value: v3(theme.grass) }, cGrass2: { value: v3(theme.grass2) }, cRock: { value: v3(theme.rock) },
    cSoil: { value: v3(theme.soil) }, cSoil2: { value: v3(theme.soil2) }, cSand: { value: v3(theme.sand || theme.soil2) },
    uSnow: { value: theme.snow }, uStrata: { value: theme.strata }, uWater: { value: Number.isFinite(water) ? water : -1000 }, uGlow: { value: 1 },
  };
}

const SURFACE = /* glsl */`
{
  vec3 p=vWPos; vec3 n=normalize(vWNrm);
  vec2 uv=p.xz*0.006;
  vec3 a=texture2D(tNoise,uv).rgb, b=texture2D(tNoise,uv*5.3+0.3).rgb, c=texture2D(tNoise,vec2(p.x+p.z,p.y)*0.012).rgb;
  vec3 grass=mix(cGrass,cGrass2,smoothstep(0.3,0.75,a.r))*(0.75+0.5*b.g);
  vec3 rock=mix(cRock,strata(p),uStrata*0.8)*(0.7+0.6*c.b);
  float slope=1.0-n.y;
  float rk=smoothstep(0.28,0.5,slope+(b.r-0.5)*0.25);
  vec3 col=mix(grass,rock,rk);
  float sand=1.0-smoothstep(uWater+8.0,uWater+26.0,p.y+(a.g-0.5)*14.0);
  col=mix(col,cSand*(0.85+0.3*b.b),sand);
  float wet=1.0-smoothstep(uWater,uWater+8.0,p.y);
  col*=1.0-wet*0.4;
  float snow=uSnow*smoothstep(250.0,330.0,p.y+(a.b-0.5)*120.0)*(1.0-smoothstep(0.35,0.6,slope));
  col=mix(col,vec3(0.85,0.9,1.0),snow);
  float scar=clamp(vScar,0.0,1.0);
  vec3 burnt=mix(strata(p)*0.8,vec3(0.05,0.04,0.035),smoothstep(0.3,1.0,scar)*(0.6+0.4*b.r));
  col=mix(col,burnt,smoothstep(0.02,0.35,scar+(b.g-0.5)*0.2));
  tEmit=vec3(3.0,0.8,0.15)*max(0.0,vScar-1.0)*smoothstep(0.45,0.8,b.r);
  tRough=mix(mix(0.92,0.6,snow),0.35,wet);
  tBump=(vec3(b.r,0.0,b.g)-vec3(0.5,0.0,0.5))*(0.5+rk*0.8);
  diffuseColor.rgb=col;
}`;

export function surfaceMaterial(uniforms) {
  return inject(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }), uniforms, SURFACE, { key: 'surface' });
}

/** 3D slab driven by the 2D occupancy grid. */
export class TerrainView {
  constructor(terrain, theme, q, seed) {
    this.group = new THREE.Group();
    this.q = q;
    this.terrain = terrain;
    this.uniforms = terrainUniforms(theme, terrain.water);
    this.orig = Float32Array.from(terrain.top, (t) => t * terrain.cell);
    this.heat = new Float32Array(terrain.cols);
    this.scar = new Float32Array(terrain.cols);
    this.noise = makeNoise2(seed);
    this.buildSurface();
    this.buildFace();
    this.buildSkirt();
    this.sync(true);
  }

  buildSurface() {
    const T = this.terrain;
    const step = this.q.terrainStep;
    this.nx = Math.floor(T.cols / step) + 1;
    this.nz = this.q.depthSegs + 1;
    this.step = step;
    const n = this.nx * this.nz;
    this.pos = new Float32Array(n * 3);
    this.nrm = new Float32Array(n * 3);
    this.scarA = new Float32Array(n);
    this.relief = new Float32Array(n);
    this.zs = [];
    for (let j = 0; j < this.nz; j++) this.zs.push(FRONT + (BACK - FRONT) * (j / (this.nz - 1)));
    for (let i = 0; i < this.nx; i++) {
      const x = Math.min(WORLD.width, i * step * T.cell);
      for (let j = 0; j < this.nz; j++) {
        const k = i * this.nz + j, z = this.zs[j];
        this.pos[k * 3] = x; this.pos[k * 3 + 2] = z;
        // Keep the lane around z=0 and the front lip exact; sculpt behind it.
        const w = THREE.MathUtils.smoothstep(-z, 18, 110);
        this.relief[k] = w * ((this.noise(x * 0.012, z * 0.012) - 0.35) * 70);
      }
    }
    const idx = [];
    for (let i = 0; i < this.nx - 1; i++) for (let j = 0; j < this.nz - 1; j++) {
      const a = i * this.nz + j, b = a + this.nz;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('scar', new THREE.BufferAttribute(this.scarA, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(600, 300, -50), 900);
    this.geo = g;
    this.surface = new THREE.Mesh(g, surfaceMaterial(this.uniforms));
    this.surface.castShadow = this.surface.receiveShadow = true;
    this.group.add(this.surface);
  }

  buildFace() {
    const T = this.terrain;
    this.mask = new Uint8Array(T.cols * T.rows * 2);
    this.maskTex = new THREE.DataTexture(this.mask, T.cols, T.rows, THREE.RGFormat);
    this.maskTex.magFilter = this.maskTex.minFilter = THREE.LinearFilter;
    const u = { ...this.uniforms, tMask: { value: this.maskTex } };
    const mat = inject(new THREE.MeshStandardMaterial({ roughness: 0.95 }), u, /* glsl */`
{
  vec2 uv=vWPos.xy/vec2(${WORLD.width}.0,${WORLD.height}.0);
  vec2 m=texture2D(tMask,uv).rg;
  if(m.r<0.5) discard;
  vec3 b=texture2D(tNoise,vWPos.xy*0.02).rgb;
  float above=texture2D(tMask,uv+vec2(0.0,0.012)).r;
  float deep=texture2D(tMask,uv+vec2(0.0,0.05)).r;
  vec3 col=strata(vWPos)*(0.7+0.6*b.g);
  col=mix(col,cGrass*0.8,(1.0-above)*0.8*(1.0-m.g));
  col*=mix(1.0,0.55,deep)*mix(0.45,1.0,smoothstep(-20.0,220.0,vWPos.y));
  col=mix(col,vec3(0.06,0.05,0.04),m.g*(1.0-deep)*0.8);
  tBump=vec3(b.r-0.5,b.b-0.5,0.0)*0.9;
  diffuseColor.rgb=col;
}`, { decl: 'uniform sampler2D tMask;', key: 'face' });
    const g = new THREE.PlaneGeometry(WORLD.width, WORLD.height);
    g.translate(WORLD.width / 2, WORLD.height / 2, FRONT);
    g.setAttribute('scar', new THREE.BufferAttribute(new Float32Array(4), 1));
    this.face = new THREE.Mesh(g, mat);
    this.face.receiveShadow = true;
    this.group.add(this.face);
  }

  buildSkirt() {
    // Side caps and a dark plinth so the slab reads as a solid block.
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(...this.uniforms.cSoil.value.toArray()).multiplyScalar(0.6), roughness: 1 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(WORLD.width, 400, FRONT - BACK), mat);
    base.position.set(WORLD.width / 2, -200, (FRONT + BACK) / 2);
    this.group.add(base);
    this.caps = [0, 1].map((s) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.nz * 6), 3));
      g.setAttribute('scar', new THREE.BufferAttribute(new Float32Array(this.nz * 2).fill(0.2), 1));
      const idx = [];
      for (let j = 0; j < this.nz - 1; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setIndex(idx);
      const m = surfaceMaterial(this.uniforms); m.side = THREE.DoubleSide;
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    });
  }

  /** Height of the rendered surface at column c and depth z. */
  heightAt(c, z, relief = 0) {
    const cur = this.terrain.top[c] * this.terrain.cell, o = this.orig[c];
    const d = cur - o;
    // Craters and mounds are bowls: full depth near the lane, fading toward the back.
    const reach = 30 + Math.abs(d) * 1.3;
    const f = z > -16 ? 1 : 1 - THREE.MathUtils.smoothstep(-z - 16, 0, reach);
    return o + d * f + relief * (d < 0 ? 1 - f * 0.7 : 1);
  }

  addBlast(x, y, r) {
    const T = this.terrain;
    for (let c = T.col(x - r * 1.3); c <= T.col(x + r * 1.3); c++) {
      const d = Math.abs(c * T.cell - x) / (r * 1.3);
      if (Math.abs(T.top[c] * T.cell - y) > r * 1.6) continue;
      const k = Math.max(0, 1 - d * d);
      this.scar[c] = Math.min(1, Math.max(this.scar[c], k));
      this.heat[c] = Math.max(this.heat[c], k);
    }
    this.pending = [Math.min(this.pending?.[0] ?? 1e9, T.col(x - r * 1.4)), Math.max(this.pending?.[1] ?? -1, T.col(x + r * 1.4))];
  }

  setTerrain(t) { this.terrain = t; this.sync(true); }

  sync(all = false) {
    const T = this.terrain;
    let d = T.takeDirty();
    if (all) d = [0, T.cols - 1];
    if (this.pending) { d = d ? [Math.min(d[0], this.pending[0]), Math.max(d[1], this.pending[1])] : this.pending; this.pending = null; }
    if (!d) return;
    const [c0, c1] = d;
    for (let r = 0; r < T.rows; r++) {
      const row = r * T.cols;
      for (let c = c0; c <= c1; c++) {
        this.mask[(row + c) * 2] = T.grid[row + c] ? 255 : 0;
        this.mask[(row + c) * 2 + 1] = this.scar[c] * 255;
      }
    }
    this.maskTex.needsUpdate = true;
    const i0 = Math.max(0, Math.floor(c0 / this.step) - 2), i1 = Math.min(this.nx - 1, Math.ceil(c1 / this.step) + 2);
    for (let i = i0; i <= i1; i++) {
      const c = Math.min(T.cols - 1, i * this.step);
      const cl = Math.max(0, c - 1), cr = Math.min(T.cols - 1, c + 1);
      const diff = Math.abs(T.top[c] * T.cell - this.orig[c]);
      const sc = Math.max(this.scar[c], Math.min(0.6, diff / 40) * (T.top[c] * T.cell < this.orig[c] ? 1 : 0.5));
      for (let j = 0; j < this.nz; j++) {
        const k = i * this.nz + j, z = this.zs[j], rl = this.relief[k];
        // Light smoothing removes stair steps from the 2-unit grid.
        const h = (this.heightAt(c, z, rl) * 2 + this.heightAt(cl, z, rl) + this.heightAt(cr, z, rl)) / 4;
        this.pos[k * 3 + 1] = h;
        const fade = z > -16 ? 1 : 1 - THREE.MathUtils.smoothstep(-z - 16, 0, 40 + diff);
        this.scarA[k] = (sc + this.heat[c]) * fade;
      }
    }
    const P = this.pos, N = this.nrm, nz = this.nz;
    for (let i = Math.max(0, i0 - 1); i <= Math.min(this.nx - 1, i1 + 1); i++) {
      for (let j = 0; j < nz; j++) {
        const k = i * nz + j;
        const l = (Math.max(0, i - 1) * nz + j) * 3, r = (Math.min(this.nx - 1, i + 1) * nz + j) * 3;
        const f = (i * nz + Math.max(0, j - 1)) * 3, b = (i * nz + Math.min(nz - 1, j + 1)) * 3;
        const dx = (P[r + 1] - P[l + 1]) / (P[r] - P[l] || 1);
        const dz = (P[f + 1] - P[b + 1]) / (P[f + 2] - P[b + 2] || 1);
        const inv = 1 / Math.hypot(dx, 1, dz);
        N[k * 3] = -dx * inv; N[k * 3 + 1] = inv; N[k * 3 + 2] = -dz * inv;
      }
    }
    for (const a of ['position', 'normal', 'scar']) this.geo.attributes[a].needsUpdate = true;
    this.caps.forEach((cap, s) => {
      const i = s ? this.nx - 1 : 0, arr = cap.geometry.attributes.position.array;
      for (let j = 0; j < nz; j++) {
        const k = (i * nz + j) * 3;
        arr.set([P[k], P[k + 1], P[k + 2], P[k], 0, P[k + 2]], j * 6);
      }
      cap.geometry.attributes.position.needsUpdate = true;
      cap.geometry.computeVertexNormals();
    });
  }

  update(dt) {
    this.coolT = (this.coolT || 0) + dt;
    if (this.coolT > 0.1) {
      let a = 1e9, b = -1;
      for (let c = 0; c < this.heat.length; c++) if (this.heat[c] > 0) {
        this.heat[c] = Math.max(0, this.heat[c] - this.coolT * 0.35);
        if (c < a) a = c; b = c;
      }
      if (b >= 0) this.pending = [Math.min(this.pending?.[0] ?? 1e9, a), Math.max(this.pending?.[1] ?? -1, b)];
      this.coolT = 0;
    }
    this.sync();
  }

  dispose() {
    this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.maskTex.dispose();
  }
}
