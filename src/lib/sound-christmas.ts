// "크리스마스 에디션" variants of the correct-answer and lesson-complete sounds: small synthesized bells with a
// sleigh-bell shimmer (no audio files). Pure WebAudio graph builders: they play into the AudioContext they are
// given (sfx.ts passes its own, already unlocked one) and never create a context themselves. Kept as quiet as the
// default sounds (peak below ~0.3).

/** Bell partials of a small glockenspiel bar: [frequency ratio, relative level, relative decay]. */
const PARTIALS: readonly (readonly [number, number, number])[] = [
  [1, 1, 1],
  [2.76, 0.3, 0.5],
  [5.4, 0.12, 0.28],
  [8.93, 0.05, 0.16],
];

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

/** 0.25 s of white noise per context (cached). */
function noise(ctx: BaseAudioContext): AudioBuffer {
  let buf = noiseBuffers.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.25), ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 0x2512;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = seed / 2147483648 - 1;
    }
    noiseBuffers.set(ctx, buf);
  }
  return buf;
}

/** One bell strike at `t0`: a few inharmonic sine partials with exponential decays. */
function bell(ctx: BaseAudioContext, out: AudioNode, freq: number, t0: number, gain: number, ring: number): number {
  let end = t0;
  for (const [ratio, level, decay] of PARTIALS) {
    const f = freq * ratio;
    if (f > 15000) continue;
    const stop = t0 + ring * decay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain * level, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, stop);
    o.connect(g).connect(out);
    o.start(t0);
    o.stop(stop + 0.02);
    end = Math.max(end, stop);
  }
  return end;
}

/** A sleigh-bell "chk": three tiny band-passed noise ticks. */
function sleigh(ctx: BaseAudioContext, out: AudioNode, t0: number, gain: number): number {
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(7400, t0);
  filter.Q.setValueAtTime(1.2, t0);
  filter.connect(out);
  let end = t0;
  [0, 0.032, 0.061].forEach((dt, i) => {
    const t = t0 + dt;
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    const g = ctx.createGain();
    const peak = gain * (1 - i * 0.28);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    src.connect(g).connect(filter);
    src.start(t, i * 0.05);
    src.stop(t + 0.09);
    end = t + 0.09;
  });
  return end;
}

/**
 * Correct answer: the default two-note rise (A5 → E6) on bells, with a sleigh-bell shimmer. ~0.6 s.
 * Returns the time (in the context's clock) when the sound has finished.
 */
export function jingleCorrect(ctx: BaseAudioContext, out: AudioNode = ctx.destination, at: number = ctx.currentTime): number {
  const a = bell(ctx, out, 880, at, 0.13, 0.55);
  const b = bell(ctx, out, 1318.5, at + 0.085, 0.12, 0.6);
  const c = sleigh(ctx, out, at + 0.085, 0.05);
  return Math.max(a, b, c);
}

const E5 = 659.25;
const G5 = 783.99;
const C5 = 523.25;
const D5 = 587.33;
/** "Jingle bells … jingle all the way" (public-domain melody): [frequency, start in eighths, ring in eighths]. */
const JINGLE: readonly (readonly [number, number, number])[] = [
  [E5, 0, 2],
  [E5, 1, 2],
  [E5, 2, 4],
  [E5, 4, 2],
  [G5, 5, 2],
  [C5, 6, 3],
  [D5, 7.5, 2],
  [E5, 8, 9],
];
const EIGHTH = 0.095;

/** Lesson complete: a short "Jingle Bells" phrase on bells with sleigh bells on the beat. ~1.3 s. */
export function jingleComplete(ctx: BaseAudioContext, out: AudioNode = ctx.destination, at: number = ctx.currentTime): number {
  let end = at;
  for (const [freq, beat, ring] of JINGLE) {
    end = Math.max(end, bell(ctx, out, freq, at + beat * EIGHTH, beat === 8 ? 0.12 : 0.1, ring * EIGHTH + 0.12));
  }
  for (const beat of [0, 2, 4, 6, 8]) end = Math.max(end, sleigh(ctx, out, at + beat * EIGHTH, beat === 8 ? 0.045 : 0.03));
  return end;
}

/** The skin's sound set, shaped like the matching entries of `sfx` in sfx.ts. */
export const christmasSounds = { correct: jingleCorrect, complete: jingleComplete } as const;
