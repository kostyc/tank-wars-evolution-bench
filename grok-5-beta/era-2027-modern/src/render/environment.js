import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD } from '../core/config.js';
import { Rng } from '../core/rng.js';
import { noiseTexture, makeNoise2 } from './noise.js';
import { surfaceMaterial, terrainUniforms, BACK } from './terrainView.js';

const v3 = (a) => new THREE.Vector3(...a);

export function skyMaterial(theme) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      tNoise: { value: noiseTexture() }, zenith: { value: v3(theme.zenith) }, horizon: { value: v3(theme.horizon) },
      groundC: { value: v3(theme.ground) }, sunC: { value: v3(theme.sun) },
      sunDir: { value: v3([theme.sunDir[0] * 0.45, 0.07 + theme.sunDir[1] * 0.12, -1]).normalize() },
      uTime: { value: 0 }, uClouds: { value: theme.clouds }, uStars: { value: theme.stars }, uWind: { value: 0 }, uFlash: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position=p.xyww; }`,
    fragmentShader: `
      uniform sampler2D tNoise; uniform vec3 zenith,horizon,groundC,sunC,sunDir; uniform float uTime,uClouds,uStars,uWind,uFlash;
      varying vec3 vDir;
      float fbm(vec2 p){ return texture2D(tNoise,p).r*0.55+texture2D(tNoise,p*2.7+0.2).g*0.3+texture2D(tNoise,p*7.1).b*0.15; }
      void main(){
        vec3 d=normalize(vDir);
        float h=max(d.y,0.0);
        vec3 col=mix(horizon,zenith,pow(smoothstep(0.0,0.35,h),0.6));
        float s=max(dot(d,sunDir),0.0);
        col+=sunC*(pow(s,10.0)*0.18+pow(s,120.0)*0.4);
        col+=sunC*smoothstep(0.99975,0.99985,s)*14.0;
        if(uStars>0.0){ vec2 g=floor(d.xy/(abs(d.z)+0.3)*420.0); float r=fract(sin(dot(g,vec2(12.9898,78.233)))*43758.5453);
          col+=vec3(step(0.9975,r))*uStars*smoothstep(0.15,0.5,h)*2.0; }
        if(d.y>0.0){
          vec2 uv=d.xz/(d.y+0.08)*0.12+vec2(uWind,uTime*0.001);
          float c=fbm(uv);
          float cov=smoothstep(0.85-uClouds*0.6,1.15-uClouds*0.6,c)*smoothstep(0.02,0.2,d.y);
          float lit=clamp((c-fbm(uv+sunDir.xz*0.03))*6.0+0.5,0.0,1.0);
          vec3 cc=mix(mix(zenith,horizon,0.6)*0.6,sunC*1.1+horizon*0.25,lit);
          cc+=sunC*pow(s,8.0)*0.8;
          col=mix(col,cc,cov*0.9);
        }
        col=mix(col,groundC,(1.0-smoothstep(-0.15,0.0,d.y)));
        col+=vec3(1.0,0.8,0.6)*uFlash;
        gl_FragColor=vec4(col,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function colored(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(color, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

function jitter(g, amt, rng) {
  const p = g.attributes.position, seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
    if (!seen.has(key)) seen.set(key, 1 + (rng() - 0.5) * amt);
    const f = seen.get(key); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f);
  }
  g.computeVertexNormals();
  return g;
}

function propGeometry(kind, theme) {
  const r = new Rng(kind), rng = () => r.next();
  const trunk = [0.12, 0.08, 0.05], leaf = theme.grass.map((v) => v * 0.9), leaf2 = theme.grass.map((v, i) => v * 0.6 + theme.grass2[i] * 0.4);
  const parts = [];
  const add = (g, c, x, y, z, sx = 1, sy = 1, sz = 1) => { g.scale(sx, sy, sz); g.translate(x, y, z); parts.push(colored(g, c)); };
  const blob = (rad, c, x, y, z, sy = 1) => add(jitter(new THREE.IcosahedronGeometry(rad, 1), 0.45, rng), c, x, y, z, 1, sy, 1);
  if (kind === 'trees') {
    add(new THREE.CylinderGeometry(0.9, 1.8, 16, 6), trunk, 0, 8, 0);
    blob(8, leaf, 0, 21, 0, 0.9); blob(6, leaf2, 5, 17, 2); blob(6, leaf, -5, 18, -2); blob(5, leaf2, 1, 27, 1); blob(5, leaf, -1, 16, 5);
  } else if (kind === 'pines') {
    add(new THREE.CylinderGeometry(0.8, 1.4, 8, 5), trunk, 0, 4, 0);
    for (let i = 0; i < 5; i++) {
      add(new THREE.ConeGeometry(8 - i * 1.5, 11 - i, 8), leaf, 0, 10 + i * 5.5, 0);
      add(new THREE.ConeGeometry(4.5 - i * 0.8, 5, 8), [0.7, 0.75, 0.82], 0, 13.5 + i * 5.2, 0);
    }
  } else if (kind === 'palms') {
    for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(1, 1.3, 6, 6), [0.3, 0.22, 0.14], i * i * 0.2, 3 + i * 5.5, 0);
    for (let i = 0; i < 8; i++) {
      const g = new THREE.ConeGeometry(2.6, 17, 4); g.scale(1, 1, 0.2); g.translate(0, 8.5, 0); g.rotateZ(-1.3 - (i % 3) * 0.35); g.rotateY(i * 0.785);
      add(g, i % 2 ? leaf : leaf2, 6, 33, 0);
    }
  } else if (kind === 'rocks') {
    add(jitter(new THREE.DodecahedronGeometry(8, 1), 0.5, rng), theme.rock, 0, 4, 0, 1, 1.2, 0.9);
    add(jitter(new THREE.DodecahedronGeometry(5, 1), 0.5, rng), theme.soil2, 8, 2, 3);
    add(jitter(new THREE.CylinderGeometry(3.5, 6, 24, 7, 4), 0.12, rng), theme.soil, -7, 10, -4);
  } else {
    add(jitter(new THREE.DodecahedronGeometry(6, 1), 0.6, rng), theme.rock, 0, 1.5, 0, 1.3, 0.8, 1);
  }
  return mergeGeometries(parts);
}

export class Environment {
  constructor(renderer, theme, terrain, q, seed) {
    this.theme = theme;
    this.group = new THREE.Group();
    this.rng = new Rng(seed);
    const noise = makeNoise2(seed + 7);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), skyMaterial(theme));
    this.sky.frustumCulled = false; this.sky.renderOrder = -10;
    this.group.add(this.sky);

    // Image-based lighting baked from the sky.
    const pm = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(this.sky.geometry, this.sky.material));
    this.envRT = pm.fromScene(envScene, 0.02, 1, 6000);
    pm.dispose();

    this.sun = new THREE.DirectionalLight(new THREE.Color(...theme.sun), theme.sunPower);
    const dir = v3(theme.sunDir).normalize();
    this.sun.target.position.set(600, 200, -40);
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 1400);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -760; sc.right = 760; sc.top = 520; sc.bottom = -520; sc.near = 200; sc.far = 3000;
    this.sun.shadow.mapSize.set(q.shadow, q.shadow);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 1.5; this.sun.shadow.radius = 3;
    this.group.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(new THREE.Color(...theme.zenith).lerp(new THREE.Color(1, 1, 1), 0.5), new THREE.Color(...theme.ground), 0.35);
    this.group.add(this.hemi);
    this.fog = new THREE.FogExp2(new THREE.Color(...theme.fog), theme.fogDensity);

    // Backdrop landscape surrounding the battlefield.
    const water = Number.isFinite(terrain.water);
    const avg = terrain.top.reduce((a, b) => a + b, 0) / terrain.top.length * terrain.cell;
    const ss = THREE.MathUtils.smoothstep;
    this.heightFn = (x, z) => {
      const far = ss(-z, 900, 4200);
      const side = ss(Math.abs(x - 600), 900, 3000);
      const n = noise(x * 0.0012, z * 0.0012, 5);
      let ridge = 0, amp = 0.55, f = 0.0006;
      for (let o = 0; o < 4; o++) { const v = 1 - Math.abs(noise(x * f + 40 + o * 7, z * f, 1) * 2 - 1); ridge += v * v * amp; amp *= 0.5; f *= 2.1; }
      const m = Math.max(far, side * 0.7);
      let h = avg * 0.55 + (n - 0.5) * 160 + ridge * theme.peaks * m + far * 60;
      if (theme.props === 'rocks') { const t = h / 160, fl = Math.floor(t); h = (fl + ss(t - fl, 0.55, 0.9)) * 160 * 0.8 + h * 0.2; }
      if (water) h = (ridge * 1.2 + n * 0.6 - 0.8) * 1300 * m - 10;
      if (z > 0) h -= ss(z, 0, 500) * 160 * (1 - side);
      return h;
    };
    const seg = q.terrainStep === 1 ? 220 : q.terrainStep === 2 ? 150 : 90;
    const g = new THREE.PlaneGeometry(1, 1, seg, seg);
    g.rotateX(-Math.PI / 2);
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      // Concentrate vertices near the battlefield.
      const u = P.getX(i) * 2, v = P.getZ(i) * 2;
      const x = 600 + Math.sign(u) * Math.pow(Math.abs(u), 1.6) * 7000;
      const z = -1500 + Math.sign(v) * Math.pow(Math.abs(v), 1.3) * (v < 0 ? 4500 : 3500);
      let h = this.heightFn(x, z);
      const inside = Math.min(x + 700, WORLD.width + 700 - x, z - (BACK - 200));
      if (inside > 0) h -= Math.min(400, inside * 1.5 + 30);
      P.setXYZ(i, x, h, z);
    }
    g.computeVertexNormals();
    g.setAttribute('scar', new THREE.BufferAttribute(new Float32Array(P.count), 1));
    const land = new THREE.Mesh(g, surfaceMaterial(terrainUniforms(theme, terrain.water, 650)));
    land.frustumCulled = false;
    this.group.add(land);

    const count = Math.floor((theme.props === 'rocks' ? 250 : 600) * q.props);
    const props = new THREE.InstancedMesh(propGeometry(theme.props, theme), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), count);
    const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    let placed = 0;
    for (let i = 0; i < count * 6 && placed < count; i++) {
      const x = this.rng.range(-1800, 3000), z = this.rng.range(-2600, 300);
      if (x > -150 && x < WORLD.width + 150 && z > BACK - 200) continue;
      if (z > 100 && Math.abs(x - 600) < 1300) continue;
      const y = this.heightFn(x, z);
      if (water && y < terrain.water + 15) continue;
      if (y > 900 || noise(x * 0.003, z * 0.003, 2) < 0.47) continue;
      if (Math.abs(this.heightFn(x + 20, z) - y) > 18) continue;
      const s = this.rng.range(1.3, 3);
      m4.compose(new THREE.Vector3(x, y - 4, z), qt.setFromAxisAngle(up, this.rng.range(0, 6.28)), new THREE.Vector3(s, s * this.rng.range(0.85, 1.2), s));
      props.setColorAt(placed, col.setScalar(this.rng.range(0.7, 1.2)));
      props.setMatrixAt(placed++, m4);
    }
    props.count = placed; props.frustumCulled = false;
    this.group.add(props);

    if (water) this.buildWater(terrain.water, theme);
  }

  /** Props on the battlefield behind the lane; removed when the ground under them is destroyed. */
  decorate(view, q) {
    const T = view.terrain;
    this.decos = [[this.theme.props, 60, -150, -50, 0.7, 1.4], ['boulder', 50, -160, 200, 0.4, 1.3]].map(([kind, num, z0, z1, s0, s1]) => {
      const n = Math.floor(num * q.props), items = [];
      for (let i = 0; i < n * 4 && items.length < n; i++) {
        const x = this.rng.range(10, WORLD.width - 10), z = this.rng.range(z0, z1);
        if (Math.abs(z) < 30) continue;
        const c = T.col(x), h = T.top[c] * T.cell;
        if (view.heightAt(x, z) < T.water + (kind === 'boulder' ? 2 : 22) || Math.abs(T.surface(x - 8) - T.surface(x + 8)) > 12) continue;
        items.push({ x, z, c, h, s: this.rng.range(s0, s1), r: this.rng.range(0, 6.28) });
      }
      const mesh = new THREE.InstancedMesh(propGeometry(kind, this.theme), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), Math.max(1, items.length));
      mesh.count = items.length; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.group.add(mesh);
      return { mesh, items };
    });
    this.updateDeco(view);
  }

  updateDeco(view) {
    const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const { mesh, items } of this.decos || []) {
      items.forEach((d, i) => {
        const T = view.terrain;
        const gone = (Math.abs(T.top[d.c] * T.cell - d.h) > 10 || view.scar[d.c] > 0.5) && Math.abs(d.z) < 110;
        const s = gone ? 0 : d.s;
        m4.compose(new THREE.Vector3(d.x, view.heightAt(d.x, d.z) - 2, d.z), qt.setFromAxisAngle(up, d.r), new THREE.Vector3(s, s, s));
        mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  buildWater(level, theme) {
    this.waterU = {
      tNoise: { value: noiseTexture() }, uTime: { value: 0 }, zenith: { value: v3(theme.zenith) }, horizon: { value: v3(theme.horizon) },
      sunC: { value: v3(theme.sun) }, sunDir: { value: this.sky.material.uniforms.sunDir.value }, fogC: { value: v3(theme.fog) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterU, transparent: true,
      vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `
        uniform sampler2D tNoise; uniform float uTime; uniform vec3 zenith,horizon,sunC,sunDir,fogC; varying vec3 vW;
        void main(){
          vec2 uv=vW.xz*0.006;
          vec3 a=texture2D(tNoise,uv+vec2(uTime*0.01,uTime*0.006)).rgb-0.5;
          vec3 b=texture2D(tNoise,uv*3.1-vec2(uTime*0.017,-uTime*0.01)).rgb-0.5;
          float fd=1.0/(1.0+length(cameraPosition-vW)*0.0015);
          vec3 n=normalize(vec3((a.r+b.g*0.8)*fd,5.0,(a.g+b.b*0.8)*fd));
          vec3 v=normalize(cameraPosition-vW);
          float fr=0.04+0.96*pow(1.0-max(dot(n,v),0.0),5.0);
          vec3 r=reflect(-v,n); r.y=abs(r.y);
          vec3 sky=mix(horizon,zenith,pow(r.y,0.5));
          vec3 col=mix(vec3(0.01,0.09,0.13),sky*0.8,clamp(fr,0.0,0.85));
          col+=sunC*pow(max(dot(r,sunDir),0.0),400.0)*6.0;
          float dist=length(cameraPosition-vW);
          col=mix(col,fogC,1.0-exp(-dist*0.00012));
          gl_FragColor=vec4(col,0.88);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const g = new THREE.PlaneGeometry(16000, 16000); g.rotateX(-Math.PI / 2); g.translate(600, level, 0);
    this.group.add(new THREE.Mesh(g, mat));
  }

  update(dt, t, wind, cam) {
    const u = this.sky.material.uniforms;
    u.uTime.value = t; u.uWind.value -= (wind * 0.0015 + 0.002) * dt;
    this.sky.position.copy(cam.position);
    if (this.waterU) this.waterU.uTime.value = t;
  }

  dispose() {
    this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.envRT.dispose();
    this.sun.shadow.map?.dispose();
  }
}
