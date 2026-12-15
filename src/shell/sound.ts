import { getPrefs, onPrefsChange } from './prefs';

/* WebAudio로 짧은 효과음만 합성한다. 오디오 파일이 없으니 오프라인에서도 그대로 동작한다. */
let ctx: AudioContext | null = null;
let enabled = getPrefs().sound;
onPrefsChange((p) => { enabled = p.sound; });

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext
    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

interface BlipOpts {
  freq: number;
  dur: number;
  gain?: number;
  type?: OscillatorType;
  /** 끝 주파수 비율 (1이면 고정) */
  slide?: number;
  delay?: number;
}

function blip({ freq, dur, gain = 0.15, type = 'sine', slide = 0.6, delay = 0 }: BlipOpts) {
  if (!enabled) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide !== 1) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur);
}

function chord(freqs: number[], dur: number, gap: number, gain = 0.16) {
  freqs.forEach((f, i) => blip({ freq: f, dur, gain, slide: 1, delay: i * gap }));
}

/** 효과음 */
export const sfx = {
  tap: () => blip({ freq: 420, dur: 0.05, gain: 0.1, type: 'triangle' }),
  place: () => blip({ freq: 320, dur: 0.08, gain: 0.16, type: 'triangle' }),
  levelUp: () => chord([523, 659, 784], 0.14, 0.08, 0.14),
  alert: () => blip({ freq: 700, dur: 0.16, gain: 0.12, type: 'sawtooth' }),
  undo: () => blip({ freq: 180, dur: 0.1, gain: 0.12 }),
  win: () => chord([523, 659, 784, 1046], 0.2, 0.11, 0.17),
  lose: () => chord([392, 330, 262], 0.22, 0.12, 0.15),
};
