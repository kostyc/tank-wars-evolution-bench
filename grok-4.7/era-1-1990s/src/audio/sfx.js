/** Square-wave beeps in the style of a PC speaker / early Sound Blaster. */

let ctx = null;
let muted = false;

function audio() {
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

export function setMuted(v) {
  muted = !!v;
}

export function isMuted() {
  return muted;
}

export function beep(freq, dur = 0.08, vol = 0.08, type = "square") {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.value = vol;
  osc.connect(gain);
  gain.connect(ac.destination);
  const t = ac.currentTime;
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export function sfx(name) {
  switch (name) {
    case "move":
      beep(220, 0.04, 0.04);
      break;
    case "aim":
      beep(440, 0.03, 0.03);
      break;
    case "fire":
      beep(180, 0.12, 0.1);
      beep(90, 0.16, 0.08);
      break;
    case "explode":
      beep(70, 0.22, 0.12);
      beep(40, 0.28, 0.1);
      break;
    case "nuke":
      beep(50, 0.5, 0.14);
      beep(30, 0.6, 0.12);
      break;
    case "hit":
      beep(140, 0.1, 0.08);
      break;
    case "shop":
      beep(660, 0.06, 0.06);
      break;
    case "buy":
      beep(880, 0.08, 0.07);
      break;
    case "error":
      beep(110, 0.12, 0.08);
      break;
    case "ui":
      beep(520, 0.04, 0.04);
      break;
    case "win":
      beep(523, 0.1, 0.07);
      setTimeout(() => beep(659, 0.1, 0.07), 90);
      setTimeout(() => beep(784, 0.16, 0.07), 180);
      break;
    case "shield":
      beep(740, 0.08, 0.06);
      break;
    default: {
      const _never = name;
      void _never;
      beep(300, 0.05, 0.04);
    }
  }
}
