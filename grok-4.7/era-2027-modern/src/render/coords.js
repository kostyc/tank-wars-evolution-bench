import { WORLD_H, WORLD_W } from "../sim/constants.js";

export const SCALE = 0.09;
export const DEPTH = 4.6;

export function simToWorld(x, y, z = 0) {
  return {
    x: (x - WORLD_W / 2) * SCALE,
    y: (WORLD_H - y) * SCALE,
    z,
  };
}

export function worldToSim(wx, wy) {
  return {
    x: wx / SCALE + WORLD_W / 2,
    y: WORLD_H - wy / SCALE,
  };
}
