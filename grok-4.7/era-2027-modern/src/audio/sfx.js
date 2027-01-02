/** Spatial, fully synthesized battlefield audio. No samples. */

let ctx = null;
let muted = false;
let master = null;
let listenerReady = false;

function audio() {
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

export function setMuted(v) {
  muted = !!v;
  if (master) master.gain.value = muted ? 0 : 0.9;
}

export function isMuted() {
  return muted;
}

export function setListener(x, y, z, fx, fy, fz) {
  const ac = audio();
  if (!ac) return;
  const l = ac.listener;
  if (l.positionX) {
    l.positionX.value = x;
    l.positionY.value = y;
    l.positionZ.value = z;
    l.forwardX.value = fx;
    l.forwardY.value = fy;
    l.forwardZ.value = fz;
    l.upX.value = 0;
    l.upY.value = 1;
    l.upZ.value = 0;
  } else if (l.setPosition) {
    l.setPosition(x, y, z);
    l.setOrientation(fx, fy, fz, 0, 1, 0);
  }
  listenerReady = true;
}

function pannerAt(x, y, z) {
  const ac = audio();
  const p = ac.createPanner();
  p.panningModel = "HRTF";
  p.distanceModel = "inverse";
  p.refDistance = 4;
  p.maxDistance = 80;
  p.rolloffFactor = 1.1;
  if (p.positionX) {
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
  } else {
    p.setPosition(x, y, z);
  }
  p.connect(master);
  return p;
}

function envGain(dur, vol) {
  const ac = audio();
  const g = ac.createGain();
  const t = ac.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  return g;
}

function tone(freq, dur, vol, type, dest) {
  const ac = audio();
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const g = envGain(dur, vol);
  osc.connect(g);
  g.connect(dest || master);
  osc.start();
  osc.stop(ac.currentTime + dur + 0.03);
}

function noiseBurst(dur, vol, dest, hp = 400) {
  const ac = audio();
  const n = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, n, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = hp;
  const g = envGain(dur, vol);
  src.connect(filter);
  filter.connect(g);
  g.connect(dest || master);
  src.start();
}

export function sfx(name, pos) {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  const dest = pos && listenerReady ? pannerAt(pos.x, pos.y, pos.z || 0) : master;
  switch (name) {
    case "move":
      tone(90, 0.05, 0.05, "sawtooth", dest);
      noiseBurst(0.04, 0.03, dest, 600);
      break;
    case "aim":
      tone(620, 0.03, 0.03, "triangle", dest);
      break;
    case "fire":
      tone(140, 0.12, 0.12, "sawtooth", dest);
      noiseBurst(0.14, 0.1, dest, 1800);
      break;
    case "explode":
      noiseBurst(0.38, 0.22, dest, 900);
      tone(55, 0.32, 0.14, "sine", dest);
      break;
    case "nuke":
      noiseBurst(0.8, 0.3, dest, 500);
      tone(32, 0.7, 0.2, "sine", dest);
      tone(48, 0.55, 0.12, "triangle", dest);
      break;
    case "hit":
      tone(180, 0.1, 0.08, "square", dest);
      break;
    case "shop":
      tone(520, 0.07, 0.05, "sine", dest);
      break;
    case "buy":
      tone(740, 0.08, 0.06, "sine", dest);
      tone(980, 0.1, 0.04, "triangle", dest);
      break;
    case "error":
      tone(110, 0.14, 0.07, "square", dest);
      break;
    case "ui":
      tone(480, 0.04, 0.04, "triangle", dest);
      break;
    case "win":
      tone(523, 0.12, 0.07, "sine", dest);
      setTimeout(() => tone(659, 0.12, 0.07, "sine"), 100);
      setTimeout(() => tone(784, 0.2, 0.07, "sine"), 200);
      break;
    case "shield":
      tone(880, 0.1, 0.05, "sine", dest);
      tone(1320, 0.12, 0.03, "triangle", dest);
      break;
    case "whoosh":
      noiseBurst(0.18, 0.05, dest, 2400);
      break;
    default: {
      const _never = name;
      void _never;
      tone(300, 0.05, 0.04, "triangle", dest);
    }
  }
}
