export type GamepadAction =
  | { type: "angle"; delta: number }
  | { type: "power"; delta: number }
  | { type: "fire" }
  | { type: "move"; dir: -1 | 1 }
  | { type: "weapon"; dir: -1 | 1 }
  | { type: "shield" }
  | { type: "tracer" };

const DEADZONE = 0.25;

export function pollGamepad(): GamepadAction[] {
  const pads = navigator.getGamepads?.();
  if (!pads) return [];
  const gp = pads[0];
  if (!gp) return [];
  const out: GamepadAction[] = [];
  const lx = gp.axes[0] ?? 0;
  const ly = -(gp.axes[1] ?? 0);
  if (lx < -DEADZONE) out.push({ type: "move", dir: -1 });
  if (lx > DEADZONE) out.push({ type: "move", dir: 1 });
  if (ly > DEADZONE) out.push({ type: "angle", delta: 2 });
  if (ly < -DEADZONE) out.push({ type: "angle", delta: -2 });
  const rt = gp.buttons[7]?.value ?? 0;
  const lt = gp.buttons[6]?.value ?? 0;
  if (rt > DEADZONE) out.push({ type: "power", delta: 2 });
  if (lt > DEADZONE) out.push({ type: "power", delta: -2 });
  if (gp.buttons[0]?.pressed) out.push({ type: "fire" });
  if (gp.buttons[5]?.pressed) out.push({ type: "weapon", dir: 1 });
  if (gp.buttons[4]?.pressed) out.push({ type: "weapon", dir: -1 });
  if (gp.buttons[2]?.pressed) out.push({ type: "shield" });
  if (gp.buttons[3]?.pressed) out.push({ type: "tracer" });
  return out;
}