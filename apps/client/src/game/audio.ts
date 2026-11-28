import { prefs } from "../storage";

/**
 * Efectos de sonido sintetizados en tiempo real con Web Audio (sin archivos).
 * Todo el sonido es original del proyecto (ver ASSETS.md).
 */
export type Sfx = "kick" | "bounce" | "header" | "post" | "whistle" | "goal" | "pickup" | "power" | "click" | "chest" | "win" | "lose" | "freeze";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (!prefs.sound) return null;
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Los navegadores exigen un gesto del usuario para activar el audio. */
export function unlockAudio(): void {
  audio();
}

function tone(c: AudioContext, opts: { type?: OscillatorType; from: number; to?: number; dur: number; vol?: number; delay?: number }): void {
  const t0 = c.currentTime + (opts.delay ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(opts.from, t0);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + opts.dur);
  g.gain.setValueAtTime(opts.vol ?? 0.3, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + opts.dur);
  osc.connect(g).connect(master!);
  osc.start(t0);
  osc.stop(t0 + opts.dur + 0.02);
}

function noise(c: AudioContext, opts: { dur: number; vol?: number; filter?: number; type?: BiquadFilterType; delay?: number; attack?: number }): void {
  const t0 = c.currentTime + (opts.delay ?? 0);
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = opts.type ?? "lowpass";
  f.frequency.value = opts.filter ?? 1200;
  const g = c.createGain();
  const attack = opts.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(opts.vol ?? 0.3, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + opts.dur);
  src.connect(f).connect(g).connect(master!);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + opts.dur + 0.02);
}

const lastPlayed = new Map<Sfx, number>();

export function play(sfx: Sfx, intensity = 1): void {
  const c = audio();
  if (!c || !master) return;
  // Evita saturar con el mismo sonido muchas veces seguidas.
  const now = c.currentTime;
  if (now - (lastPlayed.get(sfx) ?? -1) < 0.04) return;
  lastPlayed.set(sfx, now);
  const v = Math.max(0.2, Math.min(1, intensity));
  switch (sfx) {
    case "kick":
      tone(c, { type: "sine", from: 160, to: 50, dur: 0.12, vol: 0.5 * v });
      noise(c, { dur: 0.06, vol: 0.25 * v, filter: 2500 });
      break;
    case "header":
      tone(c, { type: "triangle", from: 260, to: 120, dur: 0.1, vol: 0.35 });
      break;
    case "bounce":
      tone(c, { type: "sine", from: 120, to: 60, dur: 0.08, vol: 0.25 * v });
      break;
    case "post":
      tone(c, { type: "square", from: 880, to: 840, dur: 0.35, vol: 0.12 });
      tone(c, { type: "sine", from: 1320, to: 1300, dur: 0.4, vol: 0.12 });
      break;
    case "whistle":
      tone(c, { type: "sine", from: 2300, dur: 0.18, vol: 0.18 });
      tone(c, { type: "sine", from: 2350, dur: 0.35, vol: 0.18, delay: 0.22 });
      break;
    case "goal":
      // Rugido de la grada: ruido filtrado que crece y baja.
      noise(c, { dur: 2.2, vol: 0.35, filter: 900, attack: 0.25 });
      noise(c, { dur: 1.6, vol: 0.15, filter: 3000, type: "bandpass", attack: 0.2 });
      [523, 659, 784, 1047].forEach((f, i) => tone(c, { type: "triangle", from: f, dur: 0.25, vol: 0.15, delay: i * 0.09 }));
      break;
    case "pickup":
      [660, 880, 1320].forEach((f, i) => tone(c, { type: "triangle", from: f, dur: 0.12, vol: 0.18, delay: i * 0.05 }));
      break;
    case "power":
      tone(c, { type: "sawtooth", from: 200, to: 900, dur: 0.35, vol: 0.12 });
      break;
    case "freeze":
      tone(c, { type: "sine", from: 1800, to: 600, dur: 0.4, vol: 0.12 });
      noise(c, { dur: 0.3, vol: 0.1, filter: 6000, type: "highpass" });
      break;
    case "click":
      tone(c, { type: "triangle", from: 900, to: 700, dur: 0.05, vol: 0.15 });
      break;
    case "chest":
      noise(c, { dur: 0.5, vol: 0.2, filter: 1500 });
      [523, 784, 1047, 1568].forEach((f, i) => tone(c, { type: "triangle", from: f, dur: 0.3, vol: 0.15, delay: 0.2 + i * 0.08 }));
      break;
    case "win":
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(c, { type: "triangle", from: f, dur: 0.3, vol: 0.16, delay: i * 0.11 }));
      break;
    case "lose":
      [392, 330, 262].forEach((f, i) => tone(c, { type: "triangle", from: f, dur: 0.35, vol: 0.14, delay: i * 0.18 }));
      break;
  }
}
