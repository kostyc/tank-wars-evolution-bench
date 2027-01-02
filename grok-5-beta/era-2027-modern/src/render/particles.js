import * as THREE from 'three';
import { noiseTexture } from './noise.js';

const R = (a, b) => a + Math.random() * (b - a);

/** Instanced camera-facing sprites simulated on the CPU. */
class SpritePool {
  constructor(max, additive) {
    this.max = max; this.n = 0;
    this.d = new Float32Array(max * 16); // x y z vx vy vz life max s0 s1 r g b a drag grav
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iMisc = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos); g.setAttribute('iCol', this.iCol); g.setAttribute('iMisc', this.iMisc);
    g.instanceCount = 0;
    this.additive = additive;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { tNoise: { value: noiseTexture() }, uLight: { value: new THREE.Vector3(1, 1, 1) } },
      defines: additive ? { ADD: 1 } : {},
      vertexShader: `attribute vec4 iPos; attribute vec4 iCol; attribute vec2 iMisc; varying vec2 vUv; varying vec4 vCol; varying vec2 vMisc;
        void main(){ vUv=position.xy; vCol=iCol; vMisc=iMisc;
          float a=iMisc.y*6.283+iMisc.x*1.5; vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*position.xy;
          vec4 mv=viewMatrix*vec4(iPos.xyz,1.0); mv.xy+=q*iPos.w; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D tNoise; uniform vec3 uLight; varying vec2 vUv; varying vec4 vCol; varying vec2 vMisc;
        void main(){
          float r=length(vUv); if(r>1.0) discard;
          float n=texture2D(tNoise,vUv*0.25+vMisc.y*7.0+vMisc.x*0.1).r;
          #ifdef ADD
            float a=pow(max(1.0-r,0.0),1.6)*(0.3+n*1.4);
            vec3 c=vCol.rgb*mix(vec3(1.0),vec3(1.0,0.35,0.15),smoothstep(0.2,1.0,vMisc.x));
            gl_FragColor=vec4(c*a*vCol.a,1.0);
          #else
            float a=(1.0-smoothstep(0.2,1.0,r+(n-0.5)*0.7))*vCol.a;
            float shade=0.65+0.5*(vUv.y*0.5+0.5)+ (n-0.5)*0.6;
            gl_FragColor=vec4(vCol.rgb*uLight*shade,a);
          #endif
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 6 : 5;
  }

  add(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a = 1, drag = 1, grav = 0) {
    if (this.n >= this.max) return;
    const o = this.n++ * 16, d = this.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = 0; d[o + 7] = life;
    d[o + 8] = s0; d[o + 9] = s1; d[o + 10] = r; d[o + 11] = g; d[o + 12] = b; d[o + 13] = a; d[o + 14] = drag; d[o + 15] = grav;
  }

  update(dt, wind) {
    const d = this.d, P = this.iPos.array, C = this.iCol.array, M = this.iMisc.array;
    let i = 0;
    while (i < this.n) {
      const o = i * 16;
      d[o + 6] += dt;
      if (d[o + 6] >= d[o + 7]) { this.n--; d.copyWithin(o, this.n * 16, this.n * 16 + 16); continue; }
      const k = Math.exp(-d[o + 14] * dt);
      d[o + 3] = d[o + 3] * k + wind * 3 * dt * d[o + 14];
      d[o + 4] = d[o + 4] * k - d[o + 15] * dt;
      d[o + 5] *= k;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      const t = d[o + 6] / d[o + 7];
      const e = 1 - (1 - t) * (1 - t);
      P[i * 4] = d[o]; P[i * 4 + 1] = d[o + 1]; P[i * 4 + 2] = d[o + 2]; P[i * 4 + 3] = d[o + 8] + (d[o + 9] - d[o + 8]) * e;
      C[i * 4] = d[o + 10]; C[i * 4 + 1] = d[o + 11]; C[i * 4 + 2] = d[o + 12];
      C[i * 4 + 3] = d[o + 13] * (this.additive ? 1 - t * t : Math.min(1, t * 8) * (1 - t));
      M[i * 2] = t; M[i * 2 + 1] = (d[o + 7] * 13.37) % 1;
      i++;
    }
    this.mesh.geometry.instanceCount = this.n;
    for (const a of [this.iPos, this.iCol, this.iMisc]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }
}

export class Effects {
  constructor(scene, q, theme) {
    this.scene = scene; this.k = q.particles; this.theme = theme;
    this.group = new THREE.Group(); scene.add(this.group);
    this.fire = new SpritePool(Math.floor(3000 * this.k), true);
    this.smoke = new SpritePool(Math.floor(1800 * this.k), false);
    this.smoke.mat.uniforms.uLight.value.set(...theme.sun).lerp(new THREE.Vector3(1, 1, 1), 0.5);
    this.group.add(this.smoke.mesh, this.fire.mesh);

    this.maxDebris = Math.floor(400 * this.k);
    this.debris = [];
    this.debrisMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: new THREE.Color(...theme.soil).multiplyScalar(1.2), roughness: 0.9, flatShading: true }), this.maxDebris);
    this.debrisMesh.count = 0; this.debrisMesh.frustumCulled = false; this.debrisMesh.castShadow = q.shadow > 1024;
    this.group.add(this.debrisMesh);
    this.m4 = new THREE.Matrix4(); this.qt = new THREE.Quaternion(); this.eu = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3();

    this.lights = Array.from({ length: q.lights }, () => {
      const l = new THREE.PointLight(0xff8833, 0, 400, 1.2); this.group.add(l); return { l, life: 0, max: 1, power: 0 };
    });
    this.rings = [];
    this.ringGeo = new THREE.RingGeometry(0.55, 1, 64);
    this.ballGeo = new THREE.SphereGeometry(1, 24, 16);
    this.beams = [];
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateZ(Math.PI / 2).translate(0.5, 0, 0);
    this.timed = [];
  }

  cnt(n) { return Math.max(1, Math.round(n * this.k)); }

  light(x, y, power, range, life, color = 0xff8833) {
    const s = this.lights.reduce((a, b) => (b.life / b.max < a.life / a.max ? b : a));
    s.l.position.set(x, y + 20, 40); s.l.color.set(color); s.l.distance = range;
    s.life = s.max = life; s.power = power;
  }

  glowMat(color, kind) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { c: { value: new THREE.Color(color) }, o: { value: 1 } },
      vertexShader: `varying vec2 vP; varying vec3 vN; varying vec3 vV; void main(){ vP=position.xy; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: kind === 'ring'
        ? `uniform vec3 c; uniform float o; varying vec2 vP; void main(){ float r=length(vP); float a=smoothstep(0.55,0.97,r)*(1.0-smoothstep(0.96,1.0,r)); gl_FragColor=vec4(c*a*a*o*1.5,1.0); }`
        : `uniform vec3 c; uniform float o; varying vec3 vN; varying vec3 vV; void main(){ float a=pow(max(dot(normalize(vN),normalize(vV)),0.0),3.0); gl_FragColor=vec4(c*a*o*4.0,1.0); }`,
    });
  }

  ring(x, y, r, color, life = 0.5, flat = false) {
    const m = new THREE.Mesh(this.ringGeo, this.glowMat(color, 'ring'));
    m.position.set(x, y, 0); if (flat) m.rotation.x = -Math.PI / 2;
    this.group.add(m); this.rings.push({ m, r, t: 0, life });
  }

  flashBall(x, y, r, color, life = 0.35) {
    const m = new THREE.Mesh(this.ballGeo, this.glowMat(color, 'ball'));
    m.material.side = THREE.FrontSide;
    m.position.set(x, y, 0); this.group.add(m); this.rings.push({ m, r, t: 0, life, ball: true });
  }

  chunks(x, y, n, speed, size = 2) {
    for (let i = 0; i < this.cnt(n); i++) {
      if (this.debris.length >= this.maxDebris) this.debris.shift();
      const a = R(0.15, Math.PI - 0.15), s = R(0.4, 1) * speed;
      this.debris.push({ x, y: y + 4, z: R(-10, 10), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 1.3, vz: R(-0.4, 0.4) * s, r: R(0, 6), size: R(0.6, 1.6) * size, life: R(1.5, 3) });
    }
  }

  explode(x, y, r, kind) {
    if (kind === 'rail') { this.sparks(x, y, 30, [2, 5, 10]); this.light(x, y, 3000, 200, 0.3, 0x66aaff); return; }
    const big = r >= 70, nuke = kind === 'nuke';
    const sc = r / 30;
    this.flashBall(x, y + r * 0.2, r * 1.1, 0xffaa55, big ? 0.6 : 0.25);
    this.light(x, y, 2500 * sc * sc, r * 7, big ? 1.6 : 0.6);
    if (r > 35) this.ring(x, y, r * 1.8, 0xffcc99, big ? 0.7 : 0.35);
    if (big) this.ring(x, y + 5, r * 3, 0xffaa66, 1.2, true);
    for (let i = 0; i < this.cnt(18 + r * 0.6); i++) {
      const a = R(0, 6.283), e = R(-0.3, 1), s = R(0.5, 2.6) * r;
      this.fire.add(x + R(-0.3, 0.3) * r, y + R(0, 0.4) * r, R(-0.3, 0.3) * r, Math.cos(a) * s, Math.abs(Math.sin(a)) * s * 0.9 + e * r * 0.3, R(-1, 1) * r,
        R(0.35, 0.9) * (big ? 1.6 : 1), r * 0.25, r * R(0.4, 0.7), 3.2, 1.2, 0.3, 0.6, 3.5, -30);
    }
    this.sparks(x, y, 14 + r * 0.4, [8, 4, 1.2], 120 + r * 3);
    for (let i = 0; i < this.cnt(10 + r * 0.35); i++) {
      const g = R(0.08, 0.2);
      this.smoke.add(x + R(-0.5, 0.5) * r, y + R(0, 0.6) * r, R(-0.5, 0.5) * r, R(-1, 1) * r, R(0.4, 1.4) * r + 15, R(-0.5, 0.5) * r,
        R(1.8, 3.5) * (big ? 1.6 : 1), r * 0.35, r * R(0.9, 1.5), g, g * 0.95, g * 0.9, 0.75, 1.4, -12);
    }
    this.dust(x, y, r, 8 + r * 0.2);
    this.chunks(x, y, 8 + r * 0.3, 120 + r * 2.5, 1.2 + r / 40);
    if (big) {
      // Rising mushroom column.
      const H = nuke ? 260 : 150;
      for (let i = 0; i < this.cnt(nuke ? 90 : 45); i++) {
        const a = R(0, 6.283), cap = i % 3 !== 0;
        const sp = cap ? r * 0.9 : r * 0.15;
        const vy = cap ? H * 1.1 : R(0.2, 1) * H;
        this.fire.add(x, y + 10, 0, Math.cos(a) * sp, vy, Math.sin(a) * sp, R(1.2, 2.4), r * 0.2, r * 0.45, 2.6, 0.9, 0.2, 0.5, 1.1, 0);
        const g = R(0.15, 0.3);
        this.smoke.add(x, y + 10, 0, Math.cos(a) * sp, vy, Math.sin(a) * sp, R(3.5, 6), r * 0.25, r * 0.7, g, g * 0.85, g * 0.8, 0.8, 1.1, -5);
      }
    }
  }

  sparks(x, y, n, c, speed = 220) {
    for (let i = 0; i < this.cnt(n); i++) {
      const a = R(0, 6.283), s = R(0.3, 1) * speed;
      this.fire.add(x, y, 0, Math.cos(a) * s, Math.sin(a) * s + speed * 0.3, R(-0.6, 0.6) * s, R(0.4, 1.2), 2.2, 0.8, c[0], c[1], c[2], 1, 0.8, 260);
    }
  }

  dust(x, y, r, n) {
    const [cr, cg, cb] = this.theme.soil2;
    for (let i = 0; i < this.cnt(n); i++) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      this.smoke.add(x + R(-0.5, 0.5) * r, y + 4, R(-20, 20), dir * R(0.5, 2) * r, R(5, 40), R(-20, 20), R(1.2, 2.6), r * 0.3 + 4, r * 0.9 + 10, cr * 1.4, cg * 1.4, cb * 1.4, 0.55, 1.8, -4);
    }
  }

  muzzle(x, y, angle) {
    const a = (angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
    this.light(x, y, 1500, 160, 0.15);
    for (let i = 0; i < this.cnt(12); i++) {
      const s = R(60, 260);
      this.fire.add(x, y, 0, dx * s + R(-30, 30), dy * s + R(-30, 30), R(-30, 30), R(0.08, 0.2), 5, 9, 6, 3, 1, 1, 6);
    }
    for (let i = 0; i < this.cnt(6); i++) this.smoke.add(x, y, 0, dx * 50 + R(-15, 15), dy * 50 + R(-10, 20), R(-10, 10), R(0.8, 1.6), 4, 14, 0.6, 0.6, 0.6, 0.4, 2, -8);
  }

  trail(p, color) {
    const small = p.kind === 'bomblet' || p.kind === 'warhead';
    this.fire.add(p.x, p.y, 0, R(-8, 8), R(-8, 8), 0, small ? 0.25 : 0.4, small ? 3 : 5, 1, color[0] * 5, color[1] * 5, color[2] * 5, 1, 1);
    if (!small && Math.random() < 0.7 * this.k + 0.2) this.smoke.add(p.x, p.y, 0, R(-6, 6), R(-6, 6), R(-6, 6), R(0.8, 1.5), 2.5, p.kind === 'homing' ? 12 : 8, 0.75, 0.75, 0.75, 0.35, 1, -5);
  }

  flame(x, y) {
    this.fire.add(x + R(-4, 4), y + 2, R(-14, 14), R(-8, 8), R(25, 60), 0, R(0.4, 0.8), R(6, 10), 2, 5, 1.7, 0.35, 0.9, 1);
    if (Math.random() < 0.12) this.smoke.add(x, y + 18, R(-10, 10), 0, 40, 0, R(1.5, 2.5), 6, 22, 0.06, 0.06, 0.06, 0.5, 0.8, -10);
  }

  splash(x, y, big) {
    const n = this.cnt(big ? 60 : 25);
    for (let i = 0; i < n; i++) this.smoke.add(x + R(-6, 6), y, R(-6, 6), R(-50, 50), R(80, big ? 260 : 180), R(-40, 40), R(0.7, 1.3), 3, 7, 0.8, 0.9, 1, 0.8, 0.5, 300);
    this.ring(x, y + 1, big ? 70 : 35, 0x88ccff, 0.8, true);
  }

  beam(x0, y0, x1, y1) {
    const len = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0);
    for (const [w, c] of [[1.5, [8, 10, 14]], [5, [0.6, 1.6, 5]]]) {
      const m = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.position.set(x0, y0, 0); m.rotation.z = ang; m.scale.set(len, w, w);
      this.group.add(m); this.beams.push({ m, t: 0, life: 0.8, w, len });
    }
    for (let d = 0; d < len; d += 6 / this.k) {
      const f = d / len, a = d * 0.15;
      this.fire.add(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, 0, -Math.sin(ang) * Math.cos(a) * 30, Math.cos(ang) * Math.cos(a) * 30, Math.sin(a) * 30, 0.9, 3, 1, 1, 3, 8, 1, 1.5);
    }
    this.light((x0 + x1) / 2, (y0 + y1) / 2, 5000, 400, 0.5, 0x5599ff);
  }

  burst(x, y, c, n = 30, speed = 120) {
    for (let i = 0; i < this.cnt(n); i++) {
      const a = R(0, 6.283), s = R(0.3, 1) * speed;
      this.fire.add(x, y, 0, Math.cos(a) * s, Math.sin(a) * s, R(-0.5, 0.5) * s, R(0.4, 0.9), 3.5, 1, c[0], c[1], c[2], 1, 2);
    }
  }

  update(dt, wind, terrain) {
    this.fire.update(dt, wind); this.smoke.update(dt, wind);
    for (const s of this.lights) { s.life = Math.max(0, s.life - dt); const f = s.life / s.max; s.l.intensity = s.power * f * f; }
    this.rings = this.rings.filter((r) => {
      r.t += dt; const f = r.t / r.life;
      if (f >= 1) { this.group.remove(r.m); r.m.material.dispose(); return false; }
      r.m.scale.setScalar(Math.max(0.01, r.r * (1 - (1 - f) ** 3)));
      r.m.material.uniforms.o.value = (1 - f) * (r.ball ? 1 : 0.5);
      return true;
    });
    this.beams = this.beams.filter((b) => {
      b.t += dt; const f = b.t / b.life;
      if (f >= 1) { this.group.remove(b.m); b.m.material.dispose(); return false; }
      b.m.scale.set(b.len, b.w * (1 - f), b.w * (1 - f)); b.m.material.opacity = 1 - f;
      return true;
    });
    let n = 0;
    this.debris = this.debris.filter((d) => (d.life -= dt) > 0);
    for (const d of this.debris) {
      d.vy -= 320 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.r += dt * 8;
      if (terrain && d.vy < 0 && terrain.solid(d.x, d.y)) { d.y = terrain.groundBelow(d.x, d.y + 10) + 1; d.vy *= -0.3; d.vx *= 0.5; d.vz *= 0.5; }
      const s = d.size * Math.min(1, d.life * 2);
      this.m4.compose(this.v.set(d.x, d.y, d.z), this.qt.setFromEuler(this.eu.set(d.r, d.r * 0.7, 0)), this.s.set(s, s, s));
      this.debrisMesh.setMatrixAt(n++, this.m4);
    }
    this.debrisMesh.count = n; this.debrisMesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.fire.n = this.smoke.n = 0; this.debris = [];
    for (const r of [...this.rings, ...this.beams]) { this.group.remove(r.m); r.m.material.dispose(); }
    this.rings = []; this.beams = [];
    for (const s of this.lights) { s.life = 0; s.l.intensity = 0; }
  }

  dispose() {
    this.clear(); this.scene.remove(this.group);
    for (const p of [this.fire, this.smoke]) { p.mesh.geometry.dispose(); p.mat.dispose(); }
    this.debrisMesh.geometry.dispose(); this.debrisMesh.material.dispose();
    for (const s of this.lights) s.l.dispose();
  }
}
