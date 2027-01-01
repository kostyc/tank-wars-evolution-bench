import * as THREE from "three";
import { GAME_HEIGHT, GAME_WIDTH } from "../core/constants.js";
import type { Terrain } from "../core/terrain.js";

const SEGMENTS_X = GAME_WIDTH - 1;

export class TerrainMesh {
  mesh: THREE.Mesh;
  waterMesh: THREE.Mesh | null = null;
  private geometry: THREE.BufferGeometry;
  private lastHash = "";

  constructor() {
    this.geometry = new THREE.PlaneGeometry(GAME_WIDTH, GAME_HEIGHT, SEGMENTS_X, 1);
    this.geometry.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x4a6741,
      roughness: 0.85,
      metalness: 0.05,
      flatShading: false,
    });
    this.mesh = new THREE.Mesh(this.geometry, mat);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = true;
    this.mesh.position.set(GAME_WIDTH / 2, 0, 0);
  }

  private hashTerrain(t: Terrain): string {
    let s = `${t.hasWater}|${t.waterLevel}|`;
    for (let x = 0; x < GAME_WIDTH; x += 8) {
      s += `${t.height[x].toFixed(1)},`;
    }
    return s;
  }

  sync(terrain: Terrain): void {
    const h = this.hashTerrain(terrain);
    if (h === this.lastHash) return;
    this.lastHash = h;
    const pos = this.geometry.attributes.position as THREE.BufferAttribute;
    for (let ix = 0; ix <= SEGMENTS_X; ix++) {
      const x = (ix / SEGMENTS_X) * (GAME_WIDTH - 1);
      const xi = Math.min(GAME_WIDTH - 1, Math.floor(x));
      const surfaceY = terrain.height[xi];
      const elev = GAME_HEIGHT - surfaceY;
      for (let row = 0; row <= 1; row++) {
        const idx = ix * 2 + row;
        const y = row === 0 ? elev : GAME_HEIGHT;
        pos.setY(idx, y);
        pos.setZ(idx, 0);
      }
    }
    pos.needsUpdate = true;
    this.geometry.computeVertexNormals();

    if (terrain.hasWater) {
      if (!this.waterMesh) {
        const geo = new THREE.PlaneGeometry(GAME_WIDTH - 160, GAME_HEIGHT);
        geo.rotateX(-Math.PI / 2);
        const wmat = new THREE.MeshPhysicalMaterial({
          color: 0x1a4a7a,
          roughness: 0.15,
          metalness: 0.3,
          transmission: 0.35,
          transparent: true,
          opacity: 0.75,
        });
        this.waterMesh = new THREE.Mesh(geo, wmat);
        this.waterMesh.receiveShadow = true;
        this.mesh.parent?.add(this.waterMesh);
      }
      const wl = GAME_HEIGHT - terrain.waterLevel;
      this.waterMesh.position.set(GAME_WIDTH / 2, wl / 2, -2);
      this.waterMesh.scale.y = terrain.waterLevel / GAME_HEIGHT;
      this.waterMesh.visible = true;
    } else if (this.waterMesh) {
      this.waterMesh.visible = false;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.waterMesh?.geometry.dispose();
    if (this.waterMesh) (this.waterMesh.material as THREE.Material).dispose();
  }
}