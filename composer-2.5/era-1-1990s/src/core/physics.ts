import { GRAVITY } from "./constants.js";

export interface Vec {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export function stepProjectile(p: Vec, wind: number, dt = 1): void {
  p.vx += wind * 0.002 * dt;
  p.vy += GRAVITY * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

export function fireVelocity(angleDeg: number, power: number): { vx: number; vy: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const speed = power * 0.18;
  return {
    vx: Math.cos(rad) * speed,
    vy: -Math.sin(rad) * speed,
  };
}

/** Predict landing x for still target math (no wind). */
export function predictImpactX(
  x0: number,
  y0: number,
  angleDeg: number,
  power: number,
  surfaceFn: (x: number) => number,
  maxSteps = 600,
): number | null {
  const { vx, vy } = fireVelocity(angleDeg, power);
  let x = x0;
  let y = y0;
  let vy2 = vy;
  let vx2 = vx;
  for (let i = 0; i < maxSteps; i++) {
    vy2 += GRAVITY;
    x += vx2;
    y += vy2;
    if (y >= surfaceFn(x)) return x;
    if (y > 2000 || x < -500 || x > 2000) return null;
  }
  return null;
}

/** Solve angle+power to hit target at calm wind; returns null if no solution. */
export function aimAtTarget(
  x0: number,
  y0: number,
  tx: number,
  surfaceFn: (x: number) => number,
  errorPx: number,
): { angle: number; power: number } | null {
  let best: { angle: number; power: number; err: number } | null = null;
  for (let angle = 15; angle <= 165; angle += 3) {
    for (let power = 20; power <= 100; power += 4) {
      const ix = predictImpactX(x0, y0, angle, power, surfaceFn);
      if (ix === null) continue;
      const err = Math.abs(ix - tx) + errorPx * (Math.random() - 0.5);
      if (!best || err < best.err) {
        best = { angle, power, err };
      }
    }
  }
  if (!best) return null;
  return { angle: best.angle, power: best.power };
}