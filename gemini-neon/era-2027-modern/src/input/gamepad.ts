export interface GamepadActions {
  connected: boolean;
  padName: string;
  angleDelta: number;
  powerDelta: number;
  moveDir: -1 | 0 | 1;
  firePressed: boolean;
  shieldPressed: boolean;
  tracerPressed: boolean;
  weaponPrevPressed: boolean;
  weaponNextPressed: boolean;
  pausePressed: boolean;
  helpPressed: boolean;
  replayPressed: boolean;
  confirmPressed: boolean;
  cancelPressed: boolean;
}

const DEADZONE = 0.22;

/**
 * Polls the standard Gamepad API (Xbox / PlayStation / Switch / MFi controllers)
 * with deadzone filtering, fine-aim modifier, and edge-triggered action buttons.
 */
export class GamepadController {
  private prevButtons: boolean[] = [];
  private moveCooldown = 0;

  poll(dt: number): GamepadActions {
    const empty: GamepadActions = {
      connected: false,
      padName: '',
      angleDelta: 0,
      powerDelta: 0,
      moveDir: 0,
      firePressed: false,
      shieldPressed: false,
      tracerPressed: false,
      weaponPrevPressed: false,
      weaponNextPressed: false,
      pausePressed: false,
      helpPressed: false,
      replayPressed: false,
      confirmPressed: false,
      cancelPressed: false,
    };

    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return empty;
    }

    const pads = navigator.getGamepads();
    let pad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      const candidate = pads[i];
      if (candidate && candidate.connected) {
        pad = candidate;
        break;
      }
    }
    if (!pad) {
      this.prevButtons = [];
      return empty;
    }

    const btn = (index: number): boolean => Boolean(pad!.buttons[index]?.pressed);
    const justPressed = (index: number): boolean => {
      const now = btn(index);
      const prev = Boolean(this.prevButtons[index]);
      return now && !prev;
    };

    const axisX = Math.abs(pad.axes[0] ?? 0) > DEADZONE ? (pad.axes[0] ?? 0) : 0;
    const axisY = Math.abs(pad.axes[1] ?? 0) > DEADZONE ? (pad.axes[1] ?? 0) : 0;
    const rightAxisX = Math.abs(pad.axes[2] ?? 0) > DEADZONE ? (pad.axes[2] ?? 0) : 0;

    // Fine precision modifier: LT (button 6) or L3 (button 10)
    const fine = btn(6) || btn(10);
    const speedScale = fine ? 14 : 68;

    let angleDelta = 0;
    if (axisX !== 0) {
      // Left increases angle toward 180, right decreases toward 0
      angleDelta = -axisX * speedScale * dt;
    } else if (btn(14)) {
      angleDelta = speedScale * dt; // D-pad Left
    } else if (btn(15)) {
      angleDelta = -speedScale * dt; // D-pad Right
    }

    let powerDelta = 0;
    if (axisY !== 0) {
      powerDelta = -axisY * speedScale * dt; // Up increases power
    } else if (btn(12)) {
      powerDelta = speedScale * dt; // D-pad Up
    } else if (btn(13)) {
      powerDelta = -speedScale * dt; // D-pad Down
    }

    // Tank movement via Right Stick X or LT/RT shoulder triggers? Use Right Stick X cleanly
    this.moveCooldown = Math.max(0, this.moveCooldown - dt);
    let moveDir: -1 | 0 | 1 = 0;
    if (this.moveCooldown <= 0 && Math.abs(rightAxisX) > 0.45) {
      moveDir = rightAxisX > 0 ? 1 : -1;
      this.moveCooldown = 0.06;
    }

    const actions: GamepadActions = {
      connected: true,
      padName: pad.id.slice(0, 28),
      angleDelta,
      powerDelta,
      moveDir,
      firePressed: justPressed(0) || justPressed(7), // A or RT
      confirmPressed: justPressed(0), // A
      cancelPressed: justPressed(1), // B
      tracerPressed: justPressed(2), // X
      shieldPressed: justPressed(3), // Y
      weaponPrevPressed: justPressed(4), // LB
      weaponNextPressed: justPressed(5), // RB
      helpPressed: justPressed(8), // Select / Back
      pausePressed: justPressed(9), // Start
      replayPressed: justPressed(11), // R3
    };

    this.prevButtons = pad.buttons.map((b) => Boolean(b.pressed));
    return actions;
  }
}
