import * as THREE from "three";
import { GAME_HEIGHT } from "../core/constants.js";
import type { GraphicsQuality } from "./accessibility.js";

interface Burst {
  points: THREE.Points;
  life: number;
  maxLife: number;
}

export class ParticleFx {
  private scene: THREE.Scene;
  private bursts: Burst[] = [];
  private quality: GraphicsQuality = "medium";

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  setQuality(q: GraphicsQuality): void {
    this.quality = q;
  }

  spawnExplosion(x: number, y: number, scale: number, nuke = false): void {
    const count = this.quality === "low" ? 40 : this.quality === "medium" ? 90 : 160;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const vel: THREE.Vector3[] = [];
    const gx = x;
    const gy = GAME_Y(y);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = gx;
      pos[i * 3 + 1] = gy;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 8;
      const v = new THREE.Vector3(
        (Math.random() - 0.5) * scale * (nuke ? 4 : 2),
        Math.random() * scale * 2,
        (Math.random() - 0.5) * scale,
      );
      vel.push(v);
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: nuke ? 0xffaa44 : 0xff6644,
      size: nuke ? 5 : 3,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    (points as unknown as { userVel: THREE.Vector3[] }).userVel = vel;
    this.scene.add(points);
    this.bursts.push({ points, life: 0, maxLife: nuke ? 1.8 : 1.1 });
  }

  spawnDirt(x: number, y: number): void {
    if (this.quality === "low") return;
    const count = 30;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const vel: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      pos[i * 3] = x;
      pos[i * 3 + 1] = GAME_Y(y);
      pos[i * 3 + 2] = 0;
      vel.push(
        new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 2),
      );
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0x6b5344, size: 2.5, transparent: true });
    const points = new THREE.Points(geo, mat);
    (points as unknown as { userVel: THREE.Vector3[] }).userVel = vel;
    this.scene.add(points);
    this.bursts.push({ points, life: 0, maxLife: 0.9 });
  }

  update(dt: number): void {
    const grav = 12;
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life += dt;
      const pts = b.points;
      const vel = (pts as unknown as { userVel: THREE.Vector3[] }).userVel;
      const attr = pts.geometry.attributes.position as THREE.BufferAttribute;
      for (let j = 0; j < vel.length; j++) {
        vel[j].y -= grav * dt;
        attr.setX(j, attr.getX(j) + vel[j].x * dt);
        attr.setY(j, attr.getY(j) + vel[j].y * dt);
        attr.setZ(j, attr.getZ(j) + vel[j].z * dt);
      }
      attr.needsUpdate = true;
      const mat = pts.material as THREE.PointsMaterial;
      mat.opacity = Math.max(0, 1 - b.life / b.maxLife);
      if (b.life >= b.maxLife) {
        this.scene.remove(pts);
        pts.geometry.dispose();
        mat.dispose();
        this.bursts.splice(i, 1);
      }
    }
  }
}

export function GAME_Y(gameYDown: number): number {
  return GAME_HEIGHT - gameYDown;
}