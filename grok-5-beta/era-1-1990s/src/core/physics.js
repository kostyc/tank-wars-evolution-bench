// Ballistic flight, wind and walls. Shared by live shells and CPU prediction.
import { PHYS, WORLD } from './data.js';
import { clamp } from './rng.js';

export function launchVelocity(angle, power) {
  const r = (angle * Math.PI) / 180;
  const s = (clamp(power, 0, 100) / 100) * PHYS.maxSpeed;
  return { vx: Math.cos(r) * s, vy: -Math.sin(r) * s };
}

export function muzzle(tank, angle) {
  const r = (angle * Math.PI) / 180;
  return { x: tank.x + Math.cos(r) * PHYS.barrel, y: tank.y - 5 + -Math.sin(r) * PHYS.barrel };
}

export function makeShell(tank, angle, power) {
  return { ...muzzle(tank, angle), ...launchVelocity(angle, power), t: 0 };
}

export function newWind(rng) {
  return rng.int(-PHYS.maxWind, PHYS.maxWind);
}

export function driftWind(wind, rng) {
  return clamp(wind + rng.int(-PHYS.windDrift, PHYS.windDrift), -PHYS.maxWind, PHYS.maxWind);
}

// Advance one step. Returns 'fly' | 'out' | 'wall'.
export function stepShell(s, wind, walls, dt = PHYS.dt, w = WORLD.W, h = WORLD.H) {
  s.vx += wind * PHYS.windAccel * dt;
  s.vy += PHYS.gravity * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.t += dt;
  if (s.x < 0 || s.x >= w) {
    if (walls === 'wrap') s.x = ((s.x % w) + w) % w;
    else if (walls === 'bounce') {
      if (s.x < 0) s.x = -s.x; else s.x = 2 * (w - 1) - s.x;
      s.x = clamp(s.x, 0, w - 1);
      s.vx = -s.vx;
    } else if (walls === 'concrete') {
      s.x = clamp(s.x, 0, w - 1);
      return 'wall';
    } else return 'out';
  }
  if (s.y >= h) { s.y = h - 1; return 'ground'; }
  return 'fly';
}

export function hitsTank(tank, x, y, pad = 0) {
  return tank.alive && Math.abs(x - tank.x) <= PHYS.tankHalfW + pad && y >= tank.y - PHYS.tankH - pad && y <= tank.y + pad;
}

// Predict where a plain shell lands.
export function predict(terrain, tanks, shooter, angle, power, wind, walls, opts = {}) {
  const s = makeShell(shooter, angle, power);
  const dt = opts.dt || 1 / 40;
  const path = opts.path ? [] : null;
  let minD = Infinity;
  const target = opts.target;
  for (let i = 0; i < 600; i++) {
    const px = s.x, py = s.y;
    const r = stepShell(s, wind, walls, dt, terrain.w, terrain.h);
    if (r === 'out') return { x: s.x, y: s.y, out: true, hit: null, path, minD };
    if (r === 'wall' || r === 'ground') return { x: s.x, y: s.y, out: false, hit: null, path, minD };
    if (path) path.push(s.x, s.y);
    if (target) {
      const d = Math.hypot(s.x - target.x, s.y - (target.y - 4));
      if (d < minD) minD = d;
    }
    if (s.y < -20) continue;
    const span = Math.abs(s.x - px) > 50 ? 0 : Math.hypot(s.x - px, s.y - py);
    const n = Math.max(1, Math.ceil(span / 3));
    for (let k = 1; k <= n; k++) {
      const x = n === 1 ? s.x : px + ((s.x - px) * k) / n;
      const y = n === 1 ? s.y : py + ((s.y - py) * k) / n;
      for (const t of tanks) {
        if (t === shooter && s.t < 0.3) continue;
        if (hitsTank(t, x, y)) return { x, y, out: false, hit: t, path, minD };
      }
      if (terrain.solid(x, y)) return { x, y, out: false, hit: null, path, minD };
      if (terrain.water !== null && y >= terrain.water) return { x, y, out: false, hit: null, path, minD, water: true };
    }
  }
  return { x: s.x, y: s.y, out: true, hit: null, path, minD };
}

// Damage falls off linearly from full at the centre to 25% at the edge.
export function blastDamage(weaponDamage, radius, dist) {
  const reach = radius + PHYS.tankHalfW;
  if (dist >= reach) return 0;
  const core = Math.max(0, dist - PHYS.tankHalfW);
  return Math.round(weaponDamage * (1 - 0.75 * (core / radius)));
}

export function fallDamage(dist) {
  return dist <= PHYS.fallSafe ? 0 : Math.round((dist - PHYS.fallSafe) * PHYS.fallDamage);
}
