import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD } from '../core/config.js';
import { Rng } from '../core/rng.js';
import { noiseTexture, makeNoise2 } from './noise.js';
import { surfaceMaterial, terrainUniforms, BACK, FRONT } from './terrainView.js';

const v3 = (a) => new THREE.Vector3(...a);

export function skyMaterial(theme) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      tNoise: { value: noiseTexture() }, zenith: { value: v3(theme.zenith) }, horizon: { value: v3(theme.horizon) },
      groundC: { value: v3(theme.ground) }, sunC: { value: v3(theme.sun) },
      sunDir: { value: v3([theme.sunDir[0] * 0.8, 0.16 + theme.sunDir[1] * 0.25, -1]).normalize() },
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
        vec3 col=mix(horizon,zenith,pow(smoothstep(0.0,0.7,h),0.6));
        float s=max(dot(d,sunDir),0.0);
        col+=sunC*(pow(s,6.0)*0.35+pow(s,48.0)*0.6);
        col+=sunC*smoothstep(0.9993,0.9996,s)*18.0;
        if(uStars>0.0){ vec2 g=floor(d.xy/(abs(d.z)+0.3)*420.0); float r=fract(sin(dot(g,vec2(12.9898,78.233)))*43758.5453);
          col+=vec3(step(0.9975,r))*uStars*smoothstep(0.15,0.5,h)*2.0; }
        if(d.y>0.0){
          vec2 uv=d.xz/(d.y+0.12)*0.22+vec2(uWind,uTime*0.002);
          float c=fbm(uv);
          float cov=smoothstep(1.0-uClouds-0.15,1.0-uClouds+0.25,c)*smoothstep(0.0,0.18,d.y);
          float lit=clamp((c-fbm(uv+sunDir.xz*0.03))*6.0+0.5,0.0,1.0);
          vec3 cc=mix(mix(zenith,horizon,0.5)*0.75,sunC*1.25+horizon*0.3,lit);
          cc+=sunC*pow(s,8.0)*0.8;
          col=mix(col,cc,cov*0.9);
        }
        col=mix(col,groundC,smoothstep(0.0,-0.15,d.y));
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

function propGeometry(kind, theme) {
  const trunk = [0.18, 0.11, 0.07], leaf = theme.grass.map((v) => v * 1.1);
  const parts = [];
  const add = (g, c, x, y, z, sx = 1, sy = 1, sz = 1) => { g.scale(sx, sy, sz); g.translate(x, y, z); parts.push(colored(g, c)); };
  if (kind === 'trees') {
    add(new THREE.CylinderGeometry(1.2, 2, 14, 6), trunk, 0, 7, 0);
    add(new THREE.IcosahedronGeometry(9, 1), leaf, 0, 20, 0);
    add(new THREE.IcosahedronGeometry(6.5, 1), theme.grass2, 5, 16, 2);
    add(new THREE.IcosahedronGeometry(6, 1), leaf, -5, 17, -2);
  } else if (kind === 'pines') {
    add(new THREE.CylinderGeometry(1, 1.6, 8, 5), trunk, 0, 4, 0);
    for (let i = 0; i < 3; i++) add(new THREE.ConeGeometry(9 - i * 2.4, 14 - i * 2, 7), i === 2 ? [0.6, 0.65, 0.72] : leaf, 0, 12 + i * 8, 0);
  } else if (kind === 'palms') {
    for (let i = 0; i < 5; i++) add(new THREE.CylinderGeometry(1.1, 1.4, 6, 5), [0.35, 0.26, 0.17], i * i * 0.25, 3 + i * 5.5, 0);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.ConeGeometry(3, 16, 4); g.scale(1, 1, 0.25); g.translate(0, 8, 0); g.rotateZ(-1.9); g.rotateY(i * 1.047);
      add(g, leaf, 5, 28, 0);
    }
  } else {
    add(new THREE.DodecahedronGeometry(8, 0), theme.rock, 0, 4, 0, 1, 1.3, 0.9);
    add(new THREE.DodecahedronGeometry(5, 0), theme.soil2, 7, 2, 3);
    add(new THREE.CylinderGeometry(3, 5, 26, 6), theme.soil, -6, 12, -4);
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
    this.hemi = new THREE.HemisphereLight(new THREE.Color(...theme.zenith).lerp(new THREE.Color(1, 1, 1), 0.5), new THREE.Color(...theme.ground), 0.6);
    this.group.add(this.hemi);
    this.fog = new THREE.FogExp2(new THREE.Color(...theme.fog), theme.fogDensity);

    // Backdrop landscape.
    const water = Number.isFinite(terrain.water);
    const heightFn = (x, z) => {
      const far = THREE.MathUtils.smoothstep(-z, 200, 2600);
      const side = THREE.MathUtils.smoothstep(Math.abs(x - 600), 500, 1800);
      const n = noise(x * 0.0011, z * 0.0011, 5);
      const ridge = 1 - Math.abs(noise(x * 0.0007 + 40, z * 0.0007, 4) * 2 - 1);
      let h = 60 + (n - 0.4) * 260 + Math.pow(ridge, 3) * theme.peaks * Math.max(far, side * 0.6) + far * 150;
      if (theme.props === 'rocks') h = Math.round(h / 90) * 45 + h * 0.5;
      if (water) h = h * 0.8 - 160 + far * 60;
      return h;
    };
    const seg = q.terrainStep === 1 ? 160 : 96;
    const g = new THREE.PlaneGeometry(9000, 5000, seg, Math.floor(seg * 0.6));
    g.rotateX(-Math.PI / 2); g.translate(600, 0, -2300);
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i);
      let h = heightFn(x, z);
      if (z > BACK - 20 && x > -80 && x < WORLD.width + 80) h = Math.min(h, -60);
      P.setY(i, h);
    }
    g.computeVertexNormals();
    g.setAttribute('scar', new THREE.BufferAttribute(new Float32Array(P.count), 1));
    const land = new THREE.Mesh(g, surfaceMaterial(terrainUniforms(theme, terrain.water)));
    this.group.add(land);

    // Scattered props.
    const count = Math.floor(260 * q.props);
    const props = new THREE.InstancedMesh(propGeometry(theme.props, theme), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }), count);
    const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let placed = 0;
    for (let i = 0; i < count * 4 && placed < count; i++) {
      const x = this.rng.range(-1200, 2400), z = this.rng.range(-1800, BACK - 60);
      const y = heightFn(x, z);
      if (water && y < terrain.water + 10) continue;
      if (noise(x * 0.004, z * 0.004, 2) < 0.45) continue;
      const s = this.rng.range(1.2, 3.2);
      m4.compose(new THREE.Vector3(x, y - 3, z), qt.setFromAxisAngle(up, this.rng.range(0, 6.28)), new THREE.Vector3(s, s, s));
      props.setMatrixAt(placed++, m4);
    }
    props.count = placed;
    props.receiveShadow = false;
    this.group.add(props);

    if (water) this.buildWater(terrain.water, theme);
  }

  /** Small props on the back of the playable slab; removed when the ground under them is destroyed. */
  decorate(view, q) {
    const T = view.terrain;
    const n = Math.floor(70 * q.props);
    this.deco = new THREE.InstancedMesh(propGeometry(this.theme.props, this.theme), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }), n);
    this.decoItems = [];
    for (let i = 0; i < n * 3 && this.decoItems.length < n; i++) {
      const x = this.rng.range(10, WORLD.width - 10), z = this.rng.range(BACK + 10, -45);
      const c = T.col(x), h = T.top[c] * T.cell;
      if (h < T.water + 22 || Math.abs(T.surface(x - 8) - T.surface(x + 8)) > 10) continue;
      this.decoItems.push({ x, z, c, h, s: this.rng.range(0.6, 1.3), r: this.rng.range(0, 6.28), alive: true });
    }
    this.deco.count = this.decoItems.length;
    this.deco.castShadow = true; this.deco.receiveShadow = true;
    this.deco.frustumCulled = false;
    this.group.add(this.deco);
    this.updateDeco(view);
  }

  updateDeco(view) {
    if (!this.deco) return;
    const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    this.decoItems.forEach((d, i) => {
      const T = view.terrain;
      const gone = Math.abs(T.top[d.c] * T.cell - d.h) > 14 && d.z > -90;
      const j = Math.round(((FRONT - d.z) / (FRONT - BACK)) * (view.nz - 1));
      const ii = Math.min(view.nx - 1, Math.round(d.c / view.step));
      const y = view.pos[(ii * view.nz + j) * 3 + 1];
      const s = gone ? 0 : d.s;
      m4.compose(new THREE.Vector3(d.x, y - 2, d.z), qt.setFromAxisAngle(up, d.r), new THREE.Vector3(s, s, s));
      this.deco.setMatrixAt(i, m4);
    });
    this.deco.instanceMatrix.needsUpdate = true;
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
          vec2 uv=vW.xz*0.004;
          vec3 a=texture2D(tNoise,uv+vec2(uTime*0.01,uTime*0.006)).rgb-0.5;
          vec3 b=texture2D(tNoise,uv*3.1-vec2(uTime*0.017,-uTime*0.01)).rgb-0.5;
          vec3 n=normalize(vec3(a.r+b.g*0.6,2.2,a.g+b.b*0.6));
          vec3 v=normalize(cameraPosition-vW);
          float fr=0.04+0.96*pow(1.0-max(dot(n,v),0.0),5.0);
          vec3 r=reflect(-v,n); r.y=abs(r.y);
          vec3 sky=mix(horizon,zenith,pow(r.y,0.5));
          vec3 col=mix(vec3(0.02,0.12,0.16),sky,clamp(fr*1.3,0.0,1.0));
          col+=sunC*pow(max(dot(r,sunDir),0.0),180.0)*12.0;
          float dist=length(cameraPosition-vW);
          col=mix(col,fogC,1.0-exp(-dist*0.00018));
          gl_FragColor=vec4(col,0.88);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const g = new THREE.PlaneGeometry(9000, 5000); g.rotateX(-Math.PI / 2); g.translate(600, level, FRONT - 2500);
    this.group.add(new THREE.Mesh(g, mat));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.width, level), new THREE.MeshStandardMaterial({ color: 0x1a6a80, transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false }));
    face.position.set(600, level / 2, FRONT + 0.5);
    this.group.add(face);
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
