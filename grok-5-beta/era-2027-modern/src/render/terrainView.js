import * as THREE from 'three';
import { WORLD } from '../core/config.js';
import { noiseTexture, makeNoise2 } from './noise.js';

export const FRONT = 40, BACK = -170, FORE = 520;

const v3 = (a) => new THREE.Vector3(...a);

const COMMON = /* glsl */`
uniform sampler2D tNoise;
uniform vec3 cGrass, cGrass2, cRock, cSoil, cSoil2, cSand;
uniform float uRock, uSnowLine, uSnow, uStrata, uWater, uGlow;
varying vec3 vWPos;
varying vec3 vWNrm;
varying float vScar;
vec3 strata(vec3 p){
  float n = texture2D(tNoise, vec2(p.x+p.z*0.7,p.y)*0.0021).r;
  float yy=p.y+n*70.0;
  float band = texture2D(tNoise, vec2(0.37, yy*0.0045)).g;
  float fine = texture2D(tNoise, vec2((p.x+p.z)*0.0015, yy*0.02)).b;
  return mix(cSoil, cSoil2, clamp(mix(n*0.6+fine*0.5-0.05, band*0.9+fine*0.4-0.15, uStrata), 0.0, 1.0));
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

export function terrainUniforms(theme, water, snowLine = 250) {
  return {
    tNoise: { value: noiseTexture() },
    cGrass: { value: v3(theme.grass) }, cGrass2: { value: v3(theme.grass2) }, cRock: { value: v3(theme.rock) },
    cSoil: { value: v3(theme.soil) }, cSoil2: { value: v3(theme.soil2) }, cSand: { value: v3(theme.sand || theme.soil2) },
    uSnow: { value: theme.snow }, uSnowLine: { value: snowLine }, uRock: { value: theme.rockSlope ?? 0.3 }, uStrata: { value: theme.strata }, uWater: { value: Number.isFinite(water) ? water : -1000 }, uGlow: { value: 1 },
  };
}

const SURFACE = /* glsl */`
{
  vec3 p=vWPos; vec3 n=normalize(vWNrm);
  vec2 uv=p.xz*0.0023;
  vec3 a=texture2D(tNoise,uv).rgb, m=texture2D(tNoise,uv*4.1+0.17).rgb, b=texture2D(tNoise,uv*17.0+0.3).rgb;
  vec2 side=abs(n.x)>abs(n.z)?p.zy:p.xy;
  vec3 c=texture2D(tNoise,side*0.006).rgb, c2=texture2D(tNoise,side*0.031).rgb;
  float macro=texture2D(tNoise,p.xz*0.00031).g;
  vec3 grass=mix(cGrass,cGrass2,smoothstep(0.35,0.7,a.r*0.6+macro*0.5))*(0.72+0.3*m.g+0.2*b.g+0.15*texture2D(tNoise,uv*53.0).r);
  vec3 rock=mix(cRock,strata(p),0.35+uStrata*0.6)*(0.65+0.45*c.b+0.25*c2.r);
  float slope=1.0-n.y;
  float rk=smoothstep(uRock,uRock+0.2,slope+(m.r-0.5)*0.22+(c2.g-0.5)*0.12);
  vec3 col=mix(grass,rock,rk);
  float sand=1.0-smoothstep(uWater+8.0,uWater+26.0,p.y+(a.g-0.5)*14.0);
  col=mix(col,cSand*(0.85+0.3*b.b),sand);
  float wet=1.0-smoothstep(uWater,uWater+8.0,p.y);
  col*=1.0-wet*0.45;
  float snow=uSnow*smoothstep(uSnowLine,uSnowLine+80.0,p.y+(a.b-0.5)*140.0)*(1.0-smoothstep(0.4,0.65,slope+(c.r-0.5)*0.2));
  col=mix(col,vec3(0.8,0.85,0.95),snow);
  float scar=clamp(vScar,0.0,1.0);
  vec3 burnt=mix(mix(strata(p),cRock,0.3)*(0.6+0.6*c2.g),vec3(0.035,0.03,0.028),smoothstep(0.35,1.0,scar)*(0.55+0.45*m.r));
  col=mix(col,burnt,smoothstep(0.05,0.4,scar+(b.g-0.5)*0.25*step(0.01,scar)));
  float emb=mix(texture2D(tNoise,p.xz*0.09).r,texture2D(tNoise,side*0.09).r,smoothstep(0.3,0.6,slope));
  tEmit=vec3(1.6,0.36,0.06)*max(0.0,vScar-1.0)*smoothstep(0.78,0.95,emb)*(1.0-smoothstep(20.0,70.0,abs(p.z)));
  tRough=mix(mix(0.95,0.55,snow),0.3,wet);
  vec3 f2=texture2D(tNoise,vec2(uv.x*0.8-uv.y*0.6,uv.x*0.6+uv.y*0.8)*41.0).rgb;
  vec3 gb=vec3(b.r-0.5,0.0,b.b-0.5)*0.35+vec3(f2.r-0.5,0.0,f2.g-0.5)*0.4+vec3(m.g-0.5,0.0,m.b-0.5)*0.25;
  vec3 rb=vec3(c.r-0.5,c2.g-0.5,c.g-0.5)*0.8;
  tBump=mix(gb,rb,max(rk,scar*0.7));
  diffuseColor.rgb=col;
}`;

export function surfaceMaterial(uniforms) {
  return inject(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }), uniforms, SURFACE, { key: 'surface' });
}

const sstep = THREE.MathUtils.smoothstep;

/**
 * 3D terrain surface driven by the 2D occupancy grid. The lane at z=0 matches the
 * simulation exactly; craters extend in depth as bowls and the strip blends into
 * the surrounding landscape.
 */
export class TerrainView {
  constructor(terrain, theme, q, seed, landHeight) {
    this.group = new THREE.Group();
    this.q = q;
    this.terrain = terrain;
    this.land = landHeight;
    this.uniforms = terrainUniforms(theme, terrain.water);
    this.orig = Float32Array.from(terrain.top, (t) => t * terrain.cell);
    this.heat = new Float32Array(terrain.cols);
    this.scar = new Float32Array(terrain.cols);
    this.noise = makeNoise2(seed);
    this.build();
    this.sync(true);
  }

  build() {
    const T = this.terrain, step = (this.step = this.q.terrainStep);
    this.xs = []; this.cs = [];
    const wing = [900, 600, 400, 260, 170, 110, 70, 40, 18];
    for (const w of wing) { this.xs.push(-w); this.cs.push(0); }
    this.i0 = wing.length;
    for (let c = 0; c <= T.cols; c += step) { this.xs.push(c * T.cell); this.cs.push(Math.min(T.cols - 1, c)); }
    for (const w of [...wing].reverse()) { this.xs.push(WORLD.width + w); this.cs.push(T.cols - 1); }
    this.zs = [2400, 1400, 900, FORE, 380, 290, 220, 170, 135, 110, 90, 74, 62, 52];
    const segs = this.q.depthSegs;
    for (let j = 0; j <= segs; j++) this.zs.push(FRONT + ((BACK - FRONT) * j) / segs);
    this.zs.push(BACK - 40, BACK - 90, BACK - 160, BACK - 260);
    this.nx = this.xs.length; this.nz = this.zs.length;
    const n = this.nx * this.nz;
    this.pos = new Float32Array(n * 3); this.nrm = new Float32Array(n * 3); this.scarA = new Float32Array(n);
    this.base = new Float32Array(n); this.keep = new Float32Array(n);
    // Smoothed profile for the areas away from the lane.
    const sm = new Float32Array(T.cols);
    for (let c = 0; c < T.cols; c++) { let s = 0, k = 0; for (let d = -30; d <= 30; d += 3) { s += this.orig[Math.max(0, Math.min(T.cols - 1, c + d))]; k++; } sm[c] = s / k; }
    // Much broader profile for the foreground, so narrow features do not smear toward the camera.
    const broad = new Float32Array(T.cols);
    for (let c = 0; c < T.cols; c++) { let s = 0, k = 0; for (let d = -150; d <= 150; d += 10) { s += sm[Math.max(0, Math.min(T.cols - 1, c + d))]; k++; } broad[c] = s / k; }
    const water = Number.isFinite(T.water);
    const floorY = water ? 0 : Math.max(-40, Math.min(...this.orig) - 50);
    for (let i = 0; i < this.nx; i++) for (let j = 0; j < this.nz; j++) {
      const k = i * this.nz + j, x = this.xs[i], z = this.zs[j], c = this.cs[i];
      const out = x < 0 ? -x : x > WORLD.width ? x - WORLD.width : 0;
      const away = z > 0 ? sstep(z, 22, 160) : sstep(-z, 18, 160);
      const off = Math.max(away, sstep(out, 0, 150));
      let h = this.orig[c] + (sm[c] - this.orig[c]) * off;
      const nz1 = (z > 0 ? this.noise(x * 0.006, z * 0.006, 1) : this.noise(x * 0.01, z * 0.01, 2)) - 0.5, nz2 = this.noise(x * 0.05 + 9, z * 0.05, 2) - 0.5;
      if (z > 0) {
        // The foreground falls away quickly so it never hides a tank.
        const lip = 26 + (this.noise(x * 0.01, 3.3, 1) - 0.5) * 16;
        if (!water) h += (Math.min(h, broad[c]) - h) * sstep(z, lip, lip + 160) * 0.8;
        const t = sstep(z, lip, lip + 70 + Math.max(0, (water ? h : broad[c]) - floorY) * 0.35);
        const target = Math.min(h, floorY + (water ? 0 : 40) + nz1 * 60 - sstep(z, 150, 900) * 60);
        h = h + (target - h) * t;
      } else h += off * (nz1 * 80 + nz2 * 6);
      if (z <= 0 && water) h -= sstep(-z, 40, 260) * 200;
      const blend = Math.max(sstep(out, 100, 900), sstep(-z, -BACK, -BACK + 260));
      if (blend > 0) h += (this.land(x, z) - (blend > 0.98 ? 6 : 0) - h) * blend;
      this.base[k] = h;
      this.keep[k] = 1 - sstep(out, 0, 60);
      this.pos[k * 3] = x; this.pos[k * 3 + 2] = z;
    }
    const idx = new Uint32Array((this.nx - 1) * (this.nz - 1) * 6);
    let o = 0;
    for (let i = 0; i < this.nx - 1; i++) for (let j = 0; j < this.nz - 1; j++) {
      const a = i * this.nz + j, b = a + this.nz;
      idx[o++] = a; idx[o++] = b; idx[o++] = a + 1; idx[o++] = b; idx[o++] = b + 1; idx[o++] = a + 1;
    }
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('scar', new THREE.BufferAttribute(this.scarA, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.surface = new THREE.Mesh(g, surfaceMaterial(this.uniforms));
    this.surface.frustumCulled = false;
    this.surface.castShadow = this.surface.receiveShadow = true;
    this.group.add(this.surface);
  }

  /** Rendered height near (x, z). */
  heightAt(x, z) {
    const i = this.i0 + Math.max(0, Math.min(Math.floor(this.terrain.cols / this.step), Math.round(x / this.terrain.cell / this.step)));
    let j = 0; while (j < this.nz - 1 && this.zs[j] > z) j++;
    return this.pos[(i * this.nz + j) * 3 + 1];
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
    this.queue(T.col(x - r * 1.4), T.col(x + r * 1.4));
  }

  queue(a, b) { this.pending = this.pending ? [Math.min(this.pending[0], a), Math.max(this.pending[1], b)] : [a, b]; }

  setTerrain(t) { this.terrain = t; this.sync(true); }

  delta(c) { c = Math.max(0, Math.min(this.terrain.cols - 1, c)); return this.terrain.top[c] * this.terrain.cell - this.orig[c]; }

  sync(all = false) {
    const T = this.terrain;
    const d0 = T.takeDirty();
    if (d0) this.queue(d0[0], d0[1]);
    if (all) this.queue(0, T.cols - 1);
    if (!this.pending) return;
    const [c0, c1] = this.pending; this.pending = null;
    const last = this.i0 + Math.floor(T.cols / this.step);
    let i0 = this.i0 + Math.max(0, Math.floor(c0 / this.step) - 6), i1 = Math.min(last, this.i0 + Math.ceil(c1 / this.step) + 6);
    if (all || i0 <= this.i0) i0 = all ? 0 : this.i0 - 3;
    if (all || i1 >= last) i1 = all ? this.nx - 1 : last + 3;
    for (let i = i0; i <= i1; i++) {
      const c = this.cs[i];
      const d = (this.delta(c) * 2 + this.delta(c - 1) + this.delta(c + 1)) / 4;
      let wide = 0; for (let o = -12; o <= 12; o += 4) wide += this.delta(c + o); wide /= 7;
      const mag = Math.max(Math.abs(d), Math.abs(wide));
      const reach = 25 + Math.min(mag, 90) * 1.3;
      const sc = Math.max(this.scar[c], d < -3 ? Math.min(0.7, -d / 30) : d > 3 ? 0.3 : 0);
      for (let j = 0; j < this.nz; j++) {
        const k = i * this.nz + j, az = Math.abs(this.zs[j]);
        const f = (1 - sstep(az, 14, 14 + reach)) * this.keep[k];
        const dd = d + (wide - d) * sstep(az, 14, 60);
        this.pos[k * 3 + 1] = this.base[k] + dd * f;
        this.scarA[k] = (sc + this.heat[c]) * (1 - sstep(az, 14, 30 + reach)) * this.keep[k];
      }
    }
    const P = this.pos, N = this.nrm, nz = this.nz;
    const a = Math.max(0, i0 - 1), b = Math.min(this.nx - 1, i1 + 1);
    for (let i = a; i <= b; i++) for (let j = 0; j < nz; j++) {
      const k = (i * nz + j) * 3;
      const l = (Math.max(0, i - 1) * nz + j) * 3, r = (Math.min(this.nx - 1, i + 1) * nz + j) * 3;
      const f = (i * nz + Math.max(0, j - 1)) * 3, bk = (i * nz + Math.min(nz - 1, j + 1)) * 3;
      const dx = (P[r + 1] - P[l + 1]) / (P[r] - P[l] || 1), dz = (P[f + 1] - P[bk + 1]) / (P[f + 2] - P[bk + 2] || 1);
      const inv = 1 / Math.hypot(dx, 1, dz);
      N[k] = -dx * inv; N[k + 1] = inv; N[k + 2] = -dz * inv;
    }
    for (const [name, sz] of [['position', 3], ['normal', 3], ['scar', 1]]) {
      const at = this.geo.attributes[name];
      if (all) { at.clearUpdateRanges(); this.full = true; }
      else if (!this.full) at.addUpdateRange(a * nz * sz, (b - a + 1) * nz * sz);
      at.needsUpdate = true;
    }
  }

  update(dt) {
    this.coolT = (this.coolT || 0) + dt;
    if (this.coolT > 0.1) {
      let a = 1e9, b = -1;
      for (let c = 0; c < this.heat.length; c++) if (this.heat[c] > 0) {
        this.heat[c] = Math.max(0, this.heat[c] - this.coolT * 0.35);
        if (c < a) a = c; b = c;
      }
      if (b >= 0) this.queue(a, b);
      this.coolT = 0;
    }
    this.sync();
  }

  /** Call after a frame has been drawn. */
  flushed() { this.full = false; }

  dispose() { this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
}
