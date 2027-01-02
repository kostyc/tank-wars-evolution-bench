import * as THREE from 'three';
import { WORLD, PALETTES } from '../core/config.js';
import { hashSeed, clamp } from '../core/rng.js';
import { muzzle } from '../core/physics.js';
import { THEMES, QUALITY } from './themes.js';
import { TerrainView, FRONT, BACK } from './terrainView.js';
import { Environment } from './environment.js';
import { TankView } from './tankView.js';
import { Effects } from './particles.js';
import { PostFX } from './post.js';

const TRAILS = {
  shell: [1, 0.7, 0.4], heavy: [1, 0.5, 0.25], mininuke: [0.7, 1, 0.3], nuke: [1, 0.9, 0.3], splitter: [0.8, 0.5, 1], warhead: [0.8, 0.5, 1],
  cluster: [1, 0.6, 0.2], bomblet: [1, 0.6, 0.2], roller: [0.4, 1, 0.6], bouncer: [1, 0.4, 0.8], digger: [0.9, 0.7, 0.5], dirt: [0.7, 0.5, 0.3],
  napalm: [1, 0.35, 0.1], homing: [1, 0.25, 0.25], quake: [0.6, 0.8, 1], tracer: [0.3, 1, 1],
};

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class GameRenderer {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 10, 12000);
    this.cam = { x: 600, y: 260, dist: 1300, yaw: 0, pitch: 0.16, tx: 600, ty: 260, tdist: 1300, tyaw: 0, tpitch: 0.16 };
    this.mode = 'menu';
    this.zoom = 1;
    this.trauma = 0; this.flash = 0; this.time = 0; this.aberr = 0;
    this.shock = null; this.focusHold = 0; this.focus = { x: 600, y: 250, r: 30 };
    this.dynScale = 1;
    this.tanks = [];
    this.projMeshes = new Map();
    this.projGeo = new THREE.SphereGeometry(1, 12, 8);
    this.v = new THREE.Vector3();
    this.buildHelpers();
    this.applyQuality();
    window.addEventListener('resize', () => this.resize());
  }

  buildHelpers() {
    // Aim guide: a short arc of dots showing direction and power only.
    this.guide = new THREE.InstancedMesh(new THREE.SphereGeometry(2.2, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3), transparent: true, opacity: 0.9, depthTest: false }), 14);
    this.guide.frustumCulled = false; this.guide.renderOrder = 10;
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(7, 14, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.tracerLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: new THREE.Color(0.5, 3, 3), transparent: true, opacity: 0.9 }));
    this.tracerLine.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 1500), 3));
    this.tracerLine.frustumCulled = false;
    this.scene.add(this.guide, this.marker, this.tracerLine);
  }

  applyQuality() {
    this.qName = this.settings.quality;
    this.q = QUALITY[this.qName] || QUALITY.medium;
    this.post?.dispose();
    this.post = this.q.bloom ? new PostFX(this.gl, this.q) : null;
    this.gl.toneMapping = this.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    this.dynScale = 1;
    this.resize();
    if (this.match) this.load(this.match);
  }

  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    let pr = Math.min(window.devicePixelRatio || 1, this.q.pixelRatio);
    if (w * h * pr * pr > this.q.maxPixels) pr = Math.sqrt(this.q.maxPixels / (w * h));
    pr *= this.dynScale;
    this.gl.setPixelRatio(pr);
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.post?.setSize(Math.floor(w * pr), Math.floor(h * pr));
    this.w = w; this.h = h;
  }

  color(p) { const pal = PALETTES[this.settings.palette] || PALETTES.standard; return pal[p.color % 8]; }

  clearWorld() {
    if (this.tview) { this.scene.remove(this.tview.group); this.tview.dispose(); }
    if (this.env) { this.scene.remove(this.env.group); this.env.dispose(); }
    this.fx?.dispose();
    for (const t of this.tanks) { this.scene.remove(t.root); t.dispose(); }
    for (const m of this.projMeshes.values()) { this.scene.remove(m); m.material.dispose(); }
    this.projMeshes.clear();
    if (this.wallGroup) { this.scene.remove(this.wallGroup); this.wallGroup.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
    this.tanks = [];
  }

  load(match) {
    this.clearWorld();
    this.match = match;
    const theme = (this.theme = THEMES[match.terrain.type] || THEMES.hills);
    const seed = hashSeed(match.setup.seed + ':' + match.round);
    this.env = new Environment(this.gl, theme, match.terrain, this.q, seed);
    this.tview = new TerrainView(match.terrain, theme, this.q, seed, this.env.heightFn);
    this.env.decorate(this.tview, this.q);
    this.scene.add(this.env.group, this.tview.group);
    this.scene.environment = this.env.envRT.texture;
    this.scene.environmentIntensity = theme.skyPower;
    this.scene.fog = this.env.fog;
    this.gl.toneMappingExposure = theme.exposure * 0.6;
    if (this.post) this.post.u.uExposure.value = theme.exposure;
    this.fx = new Effects(this.scene, this.q, theme);
    this.tanks = match.players.map((p) => { const t = new TankView(this.color(p)); t.angle = p.angle; t.facing = p.angle > 90 ? Math.PI : 0; this.scene.add(t.root); return t; });
    this.buildWalls(match.walls);
    this.decoVersion = -1;
    this.trauma = 0; this.flash = 0; this.focusHold = 0;
    const ys = match.tanks.map((t) => t.y);
    const hi = Math.max(...ys), lo = Math.min(...ys);
    this.spanY = hi - lo;
    this.baseY = (hi + lo) / 2 + 40;
  }

  /** Swap in another match state on the same battlefield (replays). */
  swap(match) {
    this.match = match;
    this.fx.clear();
    this.tview.setTerrain(match.terrain);
    this.tanks.forEach((t, i) => { t.angle = match.players[i].angle; });
    this.focusHold = 0;
  }

  buildWalls(kind) {
    this.wallGroup = new THREE.Group();
    this.scene.add(this.wallGroup);
    if (kind === 'open') return;
    const col = { wrap: 0xb070ff, bounce: 0x40d0ff, concrete: 0x888888 }[kind];
    for (const x of [0, WORLD.width]) {
      if (kind === 'concrete') {
        const m = new THREE.Mesh(new THREE.BoxGeometry(16, 1400, FRONT - BACK), new THREE.MeshStandardMaterial({ color: col, roughness: 0.9, transparent: true, opacity: 0.35, depthWrite: false }));
        m.position.set(x + (x ? 8 : -8), 600, (FRONT + BACK) / 2); m.receiveShadow = true;
        this.wallGroup.add(m);
      } else {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(FRONT - BACK, 1400), new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
          uniforms: { c: { value: new THREE.Color(col) }, t: { value: 0 } },
          vertexShader: `varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
          fragmentShader: `uniform vec3 c; uniform float t; varying vec2 vUv; void main(){ vec2 g=abs(fract(vUv*vec2(8.0,56.0)+vec2(0.0,t*0.5))-0.5);
            float l=smoothstep(0.44,0.5,max(g.x,g.y)); float e=(1.0-smoothstep(0.0,0.1,min(vUv.x,1.0-vUv.x)));
            gl_FragColor=vec4(c*(l*0.35+e*1.2+0.04)*(1.0-smoothstep(0.5,0.85,vUv.y)),1.0);} `,
        }));
        m.rotation.y = Math.PI / 2; m.position.set(x, 600, (FRONT + BACK) / 2);
        this.wallGroup.add(m);
      }
    }
  }

  // ---------- events ----------

  handle(e) {
    const fx = this.fx; if (!fx) return;
    const calm = this.settings.reducedMotion;
    switch (e.type) {
      case 'fire':
        if (this.tanks[e.id]) this.tanks[e.id].recoil = 1;
        if (e.weapon !== 'tracer' && e.weapon !== 'railgun') { fx.muzzle(e.x, e.y, e.angle); this.shake(0.12); }
        break;
      case 'explode': {
        fx.explode(e.x, e.y, e.radius, e.kind);
        if (e.kind !== 'rail') this.tview.addBlast(e.x, e.y, e.radius);
        this.shake(clamp(e.radius / 110, 0.12, 1));
        this.focus = { x: e.x, y: e.y, r: e.radius }; this.focusHold = 1.2;
        if (e.kind === 'nuke') this.flash = calm ? 0.25 : 1.4;
        else if (e.kind === 'mininuke') this.flash = Math.max(this.flash, calm ? 0.1 : 0.35);
        if (e.radius >= 40 && !calm) { this.shock = { x: e.x, y: e.y, t: 0, s: e.radius / 100 }; this.aberr = Math.min(1, e.radius / 100); }
        break;
      }
      case 'rail': fx.beam(e.x0, e.y0, e.x1, e.y1); this.shake(0.3); this.focus = { x: (e.x0 + e.x1) / 2, y: (e.y0 + e.y1) / 2, r: 80 }; this.focusHold = 1; break;
      case 'split': fx.burst(e.x, e.y, [4, 3, 5], 24); fx.ring(e.x, e.y, 30, 0xcc99ff, 0.4); break;
      case 'dirt': fx.dust(e.x, e.y, e.radius, 40); fx.chunks(e.x, e.y + 20, 40, 160, 3); this.focus = { x: e.x, y: e.y, r: 60 }; this.focusHold = 1; break;
      case 'napalm': fx.burst(e.x, e.y, [6, 2, 0.4], 50, 200); fx.light(e.x, e.y, 6000, 350, 3.5); this.focus = { x: e.x, y: e.y, r: 60 }; this.focusHold = 3; break;
      case 'quake': this.quake = { ...e, t: 0 }; this.focus = { x: e.x, y: e.y, r: 120 }; this.focusHold = e.duration; break;
      case 'dig': fx.chunks(e.x, e.y, 12, 120); break;
      case 'splash': fx.splash(e.x, e.y, e.big); this.focus = { x: e.x, y: e.y, r: 40 }; this.focusHold = 0.8; break;
      case 'damage': if (this.tanks[e.id]) this.tanks[e.id].hit = 1; break;
      case 'shieldUp': fx.ring(e.x, e.y + 8, 34, 0x66ccff, 0.5); break;
      case 'shieldBreak': fx.burst(e.x, e.y + 8, [1, 3, 6], 50, 160); break;
      case 'deflect': fx.burst(e.x, e.y, [6, 4, 1], 50, 180); fx.ring(e.x, e.y, 50, 0xffcc66, 0.5); break;
      case 'repair': for (let i = 0; i < 24; i++) fx.fire.add(e.x + (Math.random() - 0.5) * 30, e.y, (Math.random() - 0.5) * 20, 0, 30 + Math.random() * 40, 0, 1.2, 3, 1, 0.5, 5, 1.5, 1, 0.5); break;
      case 'land': fx.dust(e.x, e.y, 14, 6); break;
      case 'kill': fx.burst(e.x, e.y + 10, [6, 3, 1], 40, 260); this.shake(0.4); break;
      case 'wallBounce': fx.burst(e.x, e.y, [1, 3, 6], 16); break;
      default: break;
    }
  }

  shake(a) { if (!this.settings.reducedMotion) this.trauma = Math.min(1, this.trauma + a); }

  // ---------- camera ----------

  overviewDist() {
    const t = Math.tan((this.camera.fov * Math.PI) / 360);
    return Math.max((WORLD.width * 0.52) / (t * this.camera.aspect), Math.max(300, (this.spanY || 0) * 0.95 + 120) / t);
  }

  directCamera(dt) {
    const c = this.cam, m = this.match, calm = this.settings.reducedMotion;
    const over = this.overviewDist();
    let k = 2.5;
    c.tx = 600; c.ty = this.baseY; c.tdist = over; c.tyaw = 0; c.tpitch = 0.09;
    if (this.mode === 'menu') {
      const a = calm ? 0.4 : Math.sin(this.time * 0.07) * 0.7;
      c.tx = 600 + Math.sin(this.time * 0.05) * (calm ? 0 : 200); c.ty = this.baseY - 20; c.tdist = over * 0.62; c.tyaw = a; c.tpitch = 0.12;
      k = 1;
    } else if (!calm && this.mode !== 'overview') {
      const replay = this.mode === 'replay';
      const live = m.projectiles.filter((p) => p.kind !== 'tracer');
      if (m.phase === 'flight' && live.length) {
        let x = 0, y = 0, spread = 0;
        for (const p of live) { x += p.x; y += p.y; }
        x /= live.length; y /= live.length;
        for (const p of live) spread = Math.max(spread, Math.hypot(p.x - x, p.y - y));
        const p = live[0];
        c.tx = clamp(x + p.vx * 0.15, 250, 950); c.ty = clamp(y, this.baseY - 40, 900);
        c.tdist = replay ? 420 + spread * 2 : clamp(over * 0.62 + spread * 2 + Math.max(0, y - 500) * 0.8, 500, over * 1.1);
        c.tyaw = replay ? -Math.sign(p.vx || 1) * 0.55 + Math.sin(this.time * 0.5) * 0.2 : clamp(-p.vx / 2500, -0.18, 0.18);
        c.tpitch = replay ? 0.08 : 0.12; k = replay ? 5 : 3;
      } else if (this.focusHold > 0 && (m.phase === 'flight' || replay)) {
        c.tx = clamp(this.focus.x, 200, 1000); c.ty = clamp(this.focus.y + 30, 150, 600);
        c.tdist = Math.min(over, (replay ? 420 : over * 0.6) + this.focus.r * 4);
        c.tyaw = replay ? 0.45 + Math.sin(this.time * 0.4) * 0.3 : 0.12 * Math.sign(600 - this.focus.x); c.tpitch = 0.16; k = 2.5;
      } else if (m.phase === 'aim' && m.tank) {
        const t = m.tank;
        if (replay) { c.tx = t.x; c.ty = t.y + 20; c.tdist = 260; c.tyaw = 0.6; c.tpitch = 0.15; }
        else { c.tx = 600 + (t.x - 600) * 0.06; c.tdist = over; c.tyaw = ((t.x - 600) / 600) * -0.05; }
      } else if (m.phase === 'roundEnd' || m.phase === 'shop' || m.phase === 'matchEnd') {
        const w = m.tanks[m.lastWinner];
        if (w) { c.tx = w.x; c.ty = w.y + 20; c.tdist = 420; c.tyaw = Math.sin(this.time * 0.2) * 0.6; c.tpitch = 0.18; k = 1.2; }
      }
    }
    if (this.mode === 'play' || this.mode === 'overview') {
      c.tdist *= this.zoom;
      if (this.zoom < 1 && m.phase === 'aim') { c.tx += (m.tank.x - c.tx) * (1 - this.zoom) * 1.6; c.ty += (m.tank.y - c.ty) * (1 - this.zoom); }
    }
    if (this.mode === 'play' || this.mode === 'overview') c.ty -= c.tdist * (0.045 + (this.lift || 0)); // keep the action above the console
    c.x = damp(c.x, c.tx, k, dt); c.y = damp(c.y, c.ty, k, dt); c.dist = damp(c.dist, c.tdist, k * 0.8, dt);
    c.yaw = damp(c.yaw, c.tyaw, k * 0.7, dt); c.pitch = damp(c.pitch, c.tpitch, k, dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.1);
    const s = this.trauma * this.trauma * c.dist * 0.025, T = this.time * 40;
    const cp = Math.cos(c.pitch);
    this.camera.position.set(c.x + Math.sin(c.yaw) * cp * c.dist + Math.sin(T) * s, c.y + Math.sin(c.pitch) * c.dist + Math.sin(T * 1.3 + 1) * s, Math.cos(c.yaw) * cp * c.dist);
    this.camera.lookAt(c.x + Math.sin(T * 0.9) * s * 0.5, c.y, 0);
    this.camera.updateMatrixWorld();
  }

  snapCamera() {
    this.directCamera(0);
    const c = this.cam; Object.assign(c, { x: c.tx, y: c.ty, dist: c.tdist, yaw: c.tyaw, pitch: c.tpitch });
  }

  // ---------- frame ----------

  frame(dt, { showGuide = false } = {}) {
    const m = this.match;
    if (!m) return;
    this.time += dt;
    this.focusHold -= dt;
    this.tview.update(dt);
    if (this.decoVersion !== m.terrain.version && (this.decoT = (this.decoT || 0) - dt) <= 0) { this.env.updateDeco(this.tview); this.decoVersion = m.terrain.version; this.decoT = 0.25; }

    m.tanks.forEach((t, i) => {
      this.tanks[i].update(t, m.players[i], m.terrain, dt, this.time);
      if (t.alive && t.hp < 40 && dt > 0 && Math.random() < dt * 10) {
        this.fx.smoke.add(t.x, t.y + 14, 0, 0, 30, 0, 1.8, 4, 16, 0.1, 0.1, 0.1, 0.5, 0.8, -8);
        if (t.hp < 20) this.fx.flame(t.x, t.y + 10);
      }
    });

    const seen = new Set();
    for (const p of m.projectiles) {
      seen.add(p.id);
      let mesh = this.projMeshes.get(p.id);
      const col = TRAILS[p.kind] || TRAILS.shell;
      if (!mesh) {
        mesh = new THREE.Mesh(this.projGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(...col).multiplyScalar(6) }));
        const s = { nuke: 5, mininuke: 4, heavy: 3.5, bomblet: 2, warhead: 2.4, roller: 4.5 }[p.kind] || 3;
        mesh.scale.setScalar(s); this.scene.add(mesh); this.projMeshes.set(p.id, mesh);
      }
      mesh.position.set(p.x, p.y + (p.state === 'roll' ? 4 : 0), 0);
      mesh.material.depthTest = p.state !== 'dig'; mesh.renderOrder = p.state === 'dig' ? 11 : 0;
      if (dt > 0) {
        if (p.state === 'fly') this.fx.trail(p, col);
        else if (Math.random() < 0.5) this.fx.dust(p.x, p.state === 'dig' ? m.terrain.surface(p.x) : p.y, 8, 1);
      }
    }
    for (const [id, mesh] of this.projMeshes) if (!seen.has(id)) { this.scene.remove(mesh); mesh.material.dispose(); this.projMeshes.delete(id); }

    if (dt > 0) {
      for (const f of m.fires) if (Math.random() < dt * 22 * this.q.particles + 0.05) this.fx.flame(f.x, f.y);
      if (this.quake) {
        const q = this.quake; q.t += dt;
        this.shake(dt * 2.2); this.trauma = Math.min(this.trauma, 0.7);
        if (Math.random() < 0.6) { const x = q.x + (Math.random() - 0.5) * 2 * q.radius; this.fx.dust(x, m.terrain.surface(x), 20, 2); }
        if (Math.random() < 0.15) { const x = q.x + (Math.random() - 0.5) * 2 * q.radius; this.fx.chunks(x, m.terrain.surface(x), 3, 100); }
        if (q.t > q.duration) this.quake = null;
      }
    }
    for (const w of this.wallGroup.children) if (w.material.uniforms) w.material.uniforms.t.value = this.time;

    this.updateHelpers(showGuide);
    this.fx.update(dt, m.wind, m.terrain);
    this.directCamera(dt);
    this.env.update(dt, this.time, m.wind, this.camera);
    this.flash = Math.max(0, this.flash - dt * 1.2);
    this.aberr = Math.max(0, this.aberr - dt * 1.5);
    this.env.sky.material.uniforms.uFlash.value = this.flash * 0.5;

    if (this.post) {
      const u = this.post.u;
      u.uTime.value = this.time % 10; u.uFlash.value = this.flash * this.flash * 0.5; u.uAberr.value = this.aberr;
      u.uFocus.value = this.cam.dist;
      const ap = !this.q.dof ? 0 : this.mode === 'replay' ? 1.6 : this.mode === 'menu' ? 1.0 : this.cam.dist < 700 ? 0.8 : 0.25;
      u.uAperture.value = damp(u.uAperture.value, ap, 3, dt);
      if (this.shock) {
        this.shock.t += dt;
        const s = this.project(this.shock.x, this.shock.y);
        const f = this.shock.t / 0.8;
        u.uShock.value.set(s.x / this.w, 1 - s.y / this.h, f * 0.6 * this.shock.s + 0.02, Math.max(0, 1 - f) * this.shock.s);
        if (f >= 1) this.shock = null;
      } else u.uShock.value.w = 0;
      this.post.render(this.scene, this.camera);
    } else {
      this.gl.setRenderTarget(null);
      this.gl.render(this.scene, this.camera);
    }
    this.tview.flushed();
  }

  updateHelpers(show) {
    const m = this.match;
    const on = show && m.phase === 'aim';
    this.guide.visible = this.marker.visible = on;
    if (on) {
      const t = m.tank, p = m.player;
      const a = (p.angle * Math.PI) / 180, s = muzzle(t, p.angle);
      const len = p.weapon === 'railgun' ? 160 : 20 + p.power * 1.1;
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < 14; i++) {
        const d = 8 + ((i + ((this.time * 2) % 1)) / 14) * len;
        const sc = 1.3 - i / 16;
        m4.makeScale(sc, sc, sc).setPosition(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, 0);
        this.guide.setMatrixAt(i, m4);
      }
      this.guide.instanceMatrix.needsUpdate = true;
      this.marker.material.color.set(this.color(p)).multiplyScalar(2.5);
      this.marker.position.set(t.x, t.y + 88 + (this.settings.reducedMotion ? 0 : Math.sin(this.time * 4) * 4), 0);
      this.marker.rotation.y = this.time * 2;
    }
    const pts = m.tracer?.points;
    this.tracerLine.visible = !!pts && pts.length >= 4;
    if (this.tracerLine.visible) {
      const arr = this.tracerLine.geometry.attributes.position.array;
      const n = Math.min(1500, pts.length / 2);
      for (let i = 0; i < n; i++) { arr[i * 3] = pts[i * 2]; arr[i * 3 + 1] = pts[i * 2 + 1]; arr[i * 3 + 2] = 2; }
      this.tracerLine.geometry.setDrawRange(0, n);
      this.tracerLine.geometry.attributes.position.needsUpdate = true;
    }
  }

  project(x, y, z = 0) {
    this.v.set(x, y, z).project(this.camera);
    return { x: (this.v.x * 0.5 + 0.5) * this.w, y: (-this.v.y * 0.5 + 0.5) * this.h, vis: this.v.z < 1 };
  }

  /** Screen point -> world point on the z=0 plane. */
  unproject(sx, sy) {
    const o = this.camera.position;
    const d = this.v.set((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1, 0.5).unproject(this.camera).sub(o).normalize();
    const t = -o.z / d.z;
    return { x: o.x + d.x * t, y: o.y + d.y * t };
  }
}
