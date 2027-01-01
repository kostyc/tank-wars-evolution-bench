const DEAD = 0.28;

function pressed(pad, i) {
  const b = pad.buttons[i];
  return !!(b && (b.pressed || b.value > 0.55));
}

export function pollGamepad(prev) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const pad = [...pads].find((p) => p && p.connected);
  const now = {
    connected: !!pad,
    fire: false,
    tracer: false,
    shield: false,
    weaponNext: false,
    weaponPrev: false,
    pause: false,
    help: false,
    confirm: false,
    back: false,
    angle: 0,
    power: 0,
    move: 0,
    menuY: 0,
    menuX: 0,
  };
  if (!pad) return { now, edges: now };

  const ax = pad.axes[0] || 0;
  const ay = pad.axes[1] || 0;
  const rx = pad.axes[2] || 0;
  const ry = pad.axes[3] || 0;
  if (Math.abs(ax) > DEAD) now.move = ax > 0 ? 1 : -1;
  if (pressed(pad, 14)) now.move = -1;
  if (pressed(pad, 15)) now.move = 1;
  if (Math.abs(rx) > DEAD) now.angle = rx > 0 ? -1 : 1;
  if (pressed(pad, 12)) now.menuY = -1;
  if (pressed(pad, 13)) now.menuY = 1;
  if (Math.abs(ry) > DEAD) now.power = ry > 0 ? -1 : 1;
  if (pressed(pad, 12) || pressed(pad, 13)) now.power = 0;

  now.fire = pressed(pad, 0);
  now.shield = pressed(pad, 1);
  now.tracer = pressed(pad, 2);
  now.weaponNext = pressed(pad, 5) || pressed(pad, 3);
  now.weaponPrev = pressed(pad, 4);
  now.pause = pressed(pad, 9);
  now.help = pressed(pad, 8);
  now.confirm = pressed(pad, 0);
  now.back = pressed(pad, 1);
  if (Math.abs(ay) > DEAD) now.menuY = ay > 0 ? 1 : -1;
  if (Math.abs(ax) > DEAD) now.menuX = ax > 0 ? 1 : -1;
  if (pressed(pad, 14)) now.menuX = -1;
  if (pressed(pad, 15)) now.menuX = 1;

  const edges = {};
  for (const key of Object.keys(now)) {
    if (typeof now[key] === "boolean") edges[key] = now[key] && !(prev && prev[key]);
    else edges[key] = now[key];
  }
  return { now, edges };
}
