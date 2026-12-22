// Tiny synthesized sound effects (no audio files): correct / wrong / complete / tap.
// In the "크리스마스 에디션" skin (<html data-skin="christmas">, set by applySkin) correct() and complete()
// ring small bells instead (lib/sound-christmas.ts); wrong() and tap() never change.
import { useStore } from '../state/store';
import { christmasSounds } from './sound-christmas';

let ctx: AudioContext | null = null;

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Call from a user gesture once so iOS lets us play sounds later. */
export function unlockAudio() {
  const c = ac();
  if (!c) return;
  const b = c.createBuffer(1, 1, 22050);
  const s = c.createBufferSource();
  s.buffer = b;
  s.connect(c.destination);
  s.start(0);
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.18) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function enabled() {
  return useStore.getState().settings.sound;
}

/** The Christmas skin is on (data-skin is the single switch: no store read needed). */
function festive(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.skin === 'christmas';
}

export const sfx = {
  /**
   * Right answer. Bells in the Christmas skin; `plain: true` keeps the short default chime for sounds that
   * can follow each other quickly (deck triage checks), where ~0.5 s bells would overlap.
   */
  correct(opts?: { plain?: boolean }) {
    if (!enabled()) return;
    const c = !opts?.plain && festive() ? ac() : null;
    if (c) {
      christmasSounds.correct(c);
      return;
    }
    tone(880, 0, 0.12, 'sine');
    tone(1318.5, 0.09, 0.22, 'sine');
  },
  wrong() {
    if (!enabled()) return;
    tone(220, 0, 0.18, 'triangle', 0.2);
    tone(185, 0.12, 0.26, 'triangle', 0.2);
  },
  complete() {
    if (!enabled()) return;
    const c = festive() ? ac() : null;
    if (c) {
      christmasSounds.complete(c);
      return;
    }
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.1, 0.3, 'sine', 0.16));
  },
  tap() {
    if (!enabled()) return;
    tone(660, 0, 0.05, 'sine', 0.08);
  },
};
