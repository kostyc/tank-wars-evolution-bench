import { GRAVITY, POWER_TO_SPEED, TICK, WIND_ACCEL, WORLD_H, WORLD_W, clamp } from "./constants.js";

export function powerToSpeed(power) {
  return Math.max(0, power) * POWER_TO_SPEED;
}

export function angleToVel(angleDeg, power) {
  const rad = (angleDeg * Math.PI) / 180;
  const speed = powerToSpeed(power);
  return {
    vx: Math.cos(rad) * speed,
    vy: -Math.sin(rad) * speed,
  };
}

export function stepProjectile(p, wind, dt = TICK) {
  p.vx += wind * WIND_ACCEL * dt;
  p.vy += GRAVITY * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.age = (p.age || 0) + dt;
  return p;
}

export function applyWalls(p, walls, worldW = WORLD_W, worldH = WORLD_H) {
  if (walls === "open") {
    if (p.x < -8 || p.x > worldW + 8 || p.y > worldH + 20) return "gone";
    if (p.y < -40) return "fly";
    return "fly";
  }
  if (walls === "wrap") {
    if (p.x < 0) p.x += worldW;
    if (p.x >= worldW) p.x -= worldW;
    if (p.y > worldH + 20) return "gone";
    return "fly";
  }
  if (walls === "bounce") {
    if (p.x < 0) {
      p.x = 0;
      p.vx = Math.abs(p.vx);
    } else if (p.x > worldW - 1) {
      p.x = worldW - 1;
      p.vx = -Math.abs(p.vx);
    }
    if (p.y < 0) {
      p.y = 0;
      p.vy = Math.abs(p.vy);
    }
    if (p.y > worldH + 20) return "gone";
    return "fly";
  }
  if (walls === "concrete") {
    if (p.x < 0 || p.x > worldW - 1 || p.y < 0) return "detonate";
    if (p.y > worldH + 20) return "gone";
    return "fly";
  }
  return "fly";
}

export function predictArc(x, y, angle, power, wind, steps = 240, dt = TICK) {
  const v = angleToVel(angle, power);
  const p = { x, y, vx: v.vx, vy: v.vy, age: 0 };
  const pts = [{ x: p.x, y: p.y }];
  for (let i = 0; i < steps; i++) {
    stepProjectile(p, wind, dt);
    pts.push({ x: p.x, y: p.y });
    if (p.y > WORLD_H + 10 || p.x < -20 || p.x > WORLD_W + 20) break;
  }
  return pts;
}

/** Closed-form landing estimate in calm air, used as a solver seed. */
export function estimateLandingX(x0, y0, angle, power, wind, groundY) {
  const v = angleToVel(angle, power);
  const a = 0.5 * GRAVITY;
  const b = v.vy;
  const c = y0 - groundY;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return x0 + v.vx * 2;
  const t = (-b + Math.sqrt(disc)) / (2 * a);
  const x = x0 + v.vx * t + 0.5 * wind * WIND_ACCEL * t * t;
  return x;
}

export function muzzlePosition(tank) {
  const rad = (tank.angle * Math.PI) / 180;
  return {
    x: tank.x + Math.cos(rad) * 10,
    y: tank.y - 6 - Math.sin(rad) * 10,
  };
}

export function clampAim(tank) {
  tank.angle = clamp(tank.angle, 0, 180);
  tank.power = clamp(tank.power, 0, 100);
}
