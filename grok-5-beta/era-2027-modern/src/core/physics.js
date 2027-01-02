import { WORLD } from './config.js';
import { clamp } from './rng.js';

export function launchVelocity(angleDeg, power) {
  const a = (angleDeg * Math.PI) / 180;
  const s = (clamp(power, 0, 100) / 100) * WORLD.maxSpeed;
  return { vx: Math.cos(a) * s, vy: Math.sin(a) * s };
}

export function muzzle(tank, angleDeg) {
  const a = (angleDeg * Math.PI) / 180;
  return { x: tank.x + Math.cos(a) * WORLD.barrel, y: tank.y + 10 + Math.sin(a) * WORLD.barrel };
}

/** Semi-implicit Euler integration under gravity and wind. */
export function integrate(p, wind, dt = WORLD.dt) {
  p.vx += wind * WORLD.windAccel * dt;
  p.vy -= WORLD.gravity * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

/** Apply wall rules. Returns 'none' | 'out' | 'wrap' | 'bounce' | 'hit'. */
export function applyWalls(p, walls) {
  if (p.x >= 0 && p.x < WORLD.width) return p.y > WORLD.ceiling ? 'out' : 'none';
  switch (walls) {
    case 'wrap':
      p.x = ((p.x % WORLD.width) + WORLD.width) % WORLD.width;
      return 'wrap';
    case 'bounce':
      if (p.x < 0) { p.x = -p.x; p.vx = Math.abs(p.vx); } else { p.x = 2 * WORLD.width - p.x - 0.01; p.vx = -Math.abs(p.vx); }
      return 'bounce';
    case 'concrete':
      p.x = clamp(p.x, 1, WORLD.width - 1);
      return 'hit';
    default:
      return 'out';
  }
}

export function newWind(rng) { return Math.round(rng.range(-WORLD.windMax, WORLD.windMax) * 10) / 10; }

export function driftWind(wind, rng) {
  return Math.round(clamp(wind + rng.range(-WORLD.windDrift, WORLD.windDrift), -WORLD.windMax, WORLD.windMax) * 10) / 10;
}

export function tankCenter(t) { return { x: t.x, y: t.y + WORLD.tankHeight / 2 }; }

export function hitsTank(t, x, y, pad = 0) {
  const dx = x - t.x, dy = y - (t.y + WORLD.tankHeight / 2);
  const r = WORLD.tankRadius + pad;
  return dx * dx + dy * dy < r * r;
}

/**
 * Trace a plain ballistic flight. Used by the CPU solver and tests.
 * Returns impact point, closest approach to target, and optionally the path.
 */
export function traceShot({ x, y, angle, power, wind, walls, terrain, target = null, maxTime = 14, path = null }) {
  const m = muzzle({ x, y }, angle);
  const p = { x: m.x, y: m.y, ...launchVelocity(angle, power) };
  const dt = WORLD.dt;
  let best = Infinity, t = 0, result = 'timeout';
  const steps = Math.ceil(maxTime / dt);
  for (let i = 0; i < steps; i++) {
    const px = p.x, py = p.y;
    integrate(p, wind, dt);
    t += dt;
    const w = applyWalls(p, walls);
    if (w === 'out') { result = 'out'; break; }
    if (w === 'hit') { result = 'wall'; break; }
    const sx = w === 'wrap' ? p.x : px, sy = w === 'wrap' ? p.y : py;
    const n = Math.max(1, Math.ceil(Math.hypot(p.x - sx, p.y - sy) / 3));
    let hit = false;
    for (let k = 1; k <= n; k++) {
      const qx = sx + ((p.x - sx) * k) / n, qy = sy + ((p.y - sy) * k) / n;
      if (target) {
        const d = Math.hypot(qx - target.x, qy - target.y);
        if (d < best) best = d;
        if (d < WORLD.tankRadius) { p.x = qx; p.y = qy; result = 'target'; hit = true; break; }
      }
      if (qy < terrain.water) { p.x = qx; p.y = qy; result = 'water'; hit = true; break; }
      if (terrain.solid(qx, qy)) { p.x = qx; p.y = qy; result = 'ground'; hit = true; break; }
    }
    if (path && i % 3 === 0) path.push(p.x, p.y);
    if (hit) break;
  }
  return { x: p.x, y: p.y, t, result, closest: best };
}
