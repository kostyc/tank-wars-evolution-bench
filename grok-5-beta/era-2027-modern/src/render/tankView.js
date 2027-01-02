import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const clean = (g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; };
const at = (g, x, y, z, rz = 0, rx = 0) => { if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.translate(x, y, z); return clean(g); };
const box = (w, h, d, r = 0.8) => new RoundedBoxGeometry(w, h, d, 2, r);
const cyl = (r1, r2, h, s = 14) => new THREE.CylinderGeometry(r1, r2, h, s);

let GEO = null;
function geometries() {
  if (GEO) return GEO;
  const hull = mergeGeometries([
    at(box(26, 6, 15, 1.5), 0, 7, 0),
    at(box(8, 4, 14, 1), 12, 6.5, 0, -0.5),
    at(box(6, 3, 12, 0.8), -11, 10.5, 0),
    at(box(28, 1.2, 4, 0.4), 0, 8, 9.5), at(box(28, 1.2, 4, 0.4), 0, 8, -9.5),
  ]);
  const dark = [at(box(27, 6.5, 4.5, 3), 0, 3.4, 9), at(box(27, 6.5, 4.5, 3), 0, 3.4, -9)];
  const wheels = [];
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) wheels.push(at(cyl(2.3, 2.3, 1, 12), -10 + i * 5, 3.2, s * 11.2, 0, Math.PI / 2));
  const turret = mergeGeometries([
    at(box(13, 5.5, 11, 2), 0, 12.5, 0),
    at(cyl(2.4, 2.6, 2), -3, 16, 2.5),
    at(box(4, 3.5, 8, 0.6), -8, 12.5, 0),
  ]);
  const barrel = mergeGeometries([
    at(cyl(1.1, 1.4, 18), 10, 0, 0, -Math.PI / 2),
    at(cyl(1.8, 1.8, 3.5), 19, 0, 0, -Math.PI / 2),
    at(cyl(2.2, 2.2, 5), 4, 0, 0, -Math.PI / 2),
    at(cyl(1.7, 1.7, 3), 11, 0, 0, -Math.PI / 2),
  ]);
  const glow = mergeGeometries([
    at(new THREE.BoxGeometry(18, 0.8, 0.6), 0, 7.2, 7.7), at(new THREE.BoxGeometry(18, 0.8, 0.6), 0, 7.2, -7.7),
    at(new THREE.BoxGeometry(8, 0.8, 0.6), 0, 13, 5.6), at(new THREE.BoxGeometry(8, 0.8, 0.6), 0, 13, -5.6),
  ]);
  const antenna = at(cyl(0.2, 0.3, 12, 4), -6, 20, -4);
  GEO = {
    hull, dark: mergeGeometries([...dark, antenna]), wheels: mergeGeometries(wheels), turret, barrel, glow,
    shield: new THREE.IcosahedronGeometry(24, 4),
    chute: new THREE.SphereGeometry(18, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.4),
  };
  return GEO;
}

function shieldMaterial(color, hex) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uHit: { value: 0 }, uAlpha: { value: 1 }, uHex: { value: hex } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP=position; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime,uHit,uAlpha,uHex; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        float f=pow(max(1.0-abs(dot(normalize(vN),normalize(vV))),0.0),2.5);
        vec3 q=vP*0.45;
        float grid=max(max(abs(sin(q.x+q.y)),abs(sin(q.y-q.z))),abs(sin(q.z+q.x)));
        grid=smoothstep(0.93,1.0,grid)*uHex;
        float scan=smoothstep(0.9,1.0,sin(vP.y*0.25-uTime*3.0))*0.4;
        float a=(f*1.4+grid*0.35+scan*f+0.04+uHit*0.8)*uAlpha;
        gl_FragColor=vec4(uColor*a*1.6,1.0);
      }`,
  });
}

const SHIELD_COLORS = { shieldL: 0x66ccff, shieldM: 0x66ffbb, shieldH: 0xb48cff, deflector: 0xffc860 };

export class TankView {
  constructor(color) {
    const G = geometries();
    this.color = new THREE.Color(color);
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.yaw = new THREE.Group();
    this.root.add(this.body); this.body.add(this.yaw);
    this.body.scale.setScalar(1.3);
    this.paint = new THREE.MeshPhysicalMaterial({ color: this.color.clone().multiplyScalar(0.75), metalness: 0.45, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 });
    this.metal = new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.7, roughness: 0.55 });
    this.steel = new THREE.MeshStandardMaterial({ color: 0x8a8f98, metalness: 1, roughness: 0.35 });
    this.glowM = new THREE.MeshBasicMaterial({ color: this.color.clone().multiplyScalar(3) });
    const mesh = (g, m, parent = this.yaw) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
    mesh(G.hull, this.paint); mesh(G.dark, this.metal); mesh(G.wheels, this.steel); mesh(G.turret, this.paint);
    mesh(G.glow, this.glowM).castShadow = false;
    this.pivot = new THREE.Group(); this.pivot.position.set(0, 11, 0); this.body.add(this.pivot);
    this.barrel = mesh(G.barrel, this.steel, this.pivot);
    this.shield = new THREE.Mesh(G.shield, shieldMaterial(0x66ccff, 1));
    this.shield.position.y = 10; this.shield.scale.setScalar(1.15); this.shield.visible = false; this.root.add(this.shield);
    this.chute = new THREE.Group();
    const canopy = new THREE.Mesh(G.chute, new THREE.MeshStandardMaterial({ color: this.color, side: THREE.DoubleSide, roughness: 0.8 }));
    canopy.position.y = 34; canopy.castShadow = true; this.chute.add(canopy);
    const pts = [];
    for (let i = 0; i < 6; i++) { const a = i * 1.047; pts.push(0, 14, 0, Math.cos(a) * 17, 38, Math.sin(a) * 17); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.chute.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xdddddd })));
    this.chute.visible = false; this.root.add(this.chute);
    this.recoil = 0; this.tilt = 0; this.facing = 0; this.hit = 0; this.angle = 60;
  }

  update(t, p, terrain, dt, time) {
    this.root.visible = t.alive;
    if (!t.alive) return;
    this.root.position.set(t.x, t.y, 0);
    const slope = t.fallFrom !== null ? 0 : THREE.MathUtils.clamp(Math.atan(terrain.slope(t.x, t.y, 10)), -0.5, 0.5);
    this.tilt += (slope - this.tilt) * Math.min(1, dt * 8);
    this.body.rotation.z = this.tilt;
    this.angle += (p.angle - this.angle) * Math.min(1, dt * 18);
    const want = p.angle > 90 ? Math.PI : 0;
    this.facing += (want - this.facing) * Math.min(1, dt * 8);
    this.yaw.rotation.y = this.facing;
    this.pivot.rotation.z = (this.angle * Math.PI) / 180 - this.tilt;
    this.recoil = Math.max(0, this.recoil - dt * 3);
    this.barrel.position.x = -this.recoil * 5;
    this.chute.visible = t.chute;
    if (t.chute) this.chute.rotation.z = Math.sin(time * 3) * 0.08;
    this.shield.visible = !!t.shield;
    if (t.shield) {
      const u = this.shield.material.uniforms;
      u.uColor.value.set(SHIELD_COLORS[t.shield.type]);
      u.uTime.value = time; u.uHit.value = this.hit;
      u.uHex.value = t.shield.type === 'deflector' ? 0 : 1;
      u.uAlpha.value = t.shield.max ? 0.45 + 0.55 * (t.shield.hp / t.shield.max) : 1.2;
    }
    this.hit = Math.max(0, this.hit - dt * 2.5);
  }

  dispose() {
    for (const m of [this.paint, this.metal, this.steel, this.glowM, this.shield.material]) m.dispose();
  }
}
