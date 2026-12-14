// Tiny WebAudio synth: no assets, just oscillators shaped into game sounds.
// The context is created lazily on the first user gesture (browser policy).
let ctx = null;
let muted = false;

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sound = {
  get muted() { return muted; },
  toggle() { muted = !muted; return muted; },
  select() { tone(660, 0.07, 'triangle', 0.08); },
  move() { tone(220, 0.12, 'triangle', 0.07, 330); },
  swing() { tone(900, 0.14, 'sawtooth', 0.05, 240); },
  hit() { tone(160, 0.18, 'square', 0.14, 70); tone(90, 0.22, 'sine', 0.18, 50); },
  miss() { tone(1200, 0.16, 'sine', 0.06, 500); },
  bow() { tone(1400, 0.2, 'sine', 0.07, 700); },
  blast() { tone(120, 0.45, 'sawtooth', 0.16, 40); tone(60, 0.5, 'sine', 0.22, 32, 0.02); },
  heal() { tone(523, 0.22, 'sine', 0.1); tone(784, 0.3, 'sine', 0.1, null, 0.12); },
  death() { tone(320, 0.5, 'triangle', 0.14, 60); },
  turn() { tone(392, 0.16, 'triangle', 0.1); tone(587, 0.24, 'triangle', 0.1, null, 0.14); },
  enemyTurn() { tone(196, 0.2, 'triangle', 0.11); tone(147, 0.3, 'triangle', 0.11, null, 0.16); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.34, 'triangle', 0.13, null, i * 0.16)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'triangle', 0.12, null, i * 0.2)); },
};
