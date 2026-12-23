// Plays recorded voice clips through one <audio> element, hardened for iOS (docs/research/ios-pwa.md §1):
// - an element may play on its own only after it was started inside a tap once → one element for everything,
//   started with a moment of silence in the first tap (unlock)
// - "ended" sometimes never fires → playback counts as over when its position stops moving
// - a phone call, the lock screen or taken-out earphones pause it → that ends the clip, but is no failure
// - after an interruption play() can hang for good → that element is given up, the next tap starts a new one
// The learner's own recordings play through their own element (SpeakView).

/** ended: heard to the end; paused: stopped on the way (by stop() or by the phone); failed: say it another way. */
export type Played = 'ended' | 'paused' | 'failed';

/** Not a sound this long after play(): it will not start any more. */
const START_MS = 3000;
/** The position has not moved for this long: over, but "ended" never came. */
const STALL_MS = 1500;
const POLL_MS = 250;
const EVENTS = ['ended', 'pause', 'error'] as const;

let el: HTMLAudioElement | null = null;
let unlocked = false;
/** settles the clip that is playing (null = nothing is) */
let settle: ((how: Played) => void) | null = null;

function element(): HTMLAudioElement | null {
  if (el || typeof Audio === 'undefined') return el;
  el = new Audio();
  el.preload = 'auto';
  el.setAttribute('playsinline', '');
  return el;
}

/** 50 ms of silence: 8 kHz, 8-bit mono WAV. */
function silence(): string {
  const samples = 400;
  const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => String.fromCharCode((n >> (8 * i)) & 255)).join('');
  const wav = `RIFF${le(36 + samples, 4)}WAVEfmt ${le(16, 4)}${le(1, 2)}${le(1, 2)}${le(8000, 4)}${le(8000, 4)}${le(1, 2)}${le(8, 2)}data${le(samples, 4)}`;
  return `data:audio/wav;base64,${btoa(wav + '\x80'.repeat(samples))}`;
}

const nameOf = (e: unknown) => (e as { name?: string } | null)?.name;
/** iOS refused to play without a tap: the next tap has to unlock again. */
function noteBlocked(e: unknown) {
  if (nameOf(e) === 'NotAllowedError') unlocked = false;
}

/** Call inside a tap (unlockTts does): later clips may then start by themselves. */
export function unlock(): void {
  const a = element();
  if (!a || unlocked) return;
  unlocked = true;
  if (settle) return; // a clip is playing through it already
  a.src = silence();
  a.play()?.catch(noteBlocked);
}

/** Plays a clip to its end. Never rejects. */
export function play(clip: Blob, rate = 1): Promise<Played> {
  stop();
  const a = element();
  if (!a) return Promise.resolve('failed');
  return new Promise((resolve) => {
    let url = '';
    const done = (how: Played) => {
      if (settle !== done) return;
      settle = null;
      clearInterval(watch);
      for (const type of EVENTS) a.removeEventListener(type, onEvent);
      a.pause(); // a clip given up on must not start late (after a call), over the voice that replaced it
      if (url) URL.revokeObjectURL(url);
      resolve(how);
    };
    settle = done;
    // an event of the previous clip can still arrive now: what counts is the state of the element, and a pause
    // only once this clip has started (before that play() itself says what became of it)
    let started = false;
    const onEvent = () => {
      if (a.error) done('failed');
      else if (a.ended) done('ended');
      else if (a.paused && started) done('paused');
    };
    let at = 0;
    let movedAt = Date.now();
    const watch = setInterval(() => {
      const still = Date.now() - movedAt;
      if (a.currentTime !== at) {
        at = a.currentTime;
        movedAt = Date.now();
      } else if (at > 0 && still >= STALL_MS) done('ended');
      else if (at === 0 && still >= START_MS) {
        if (el === a) {
          el = null;
          unlocked = false;
        }
        done('failed');
      }
    }, POLL_MS);

    try {
      url = URL.createObjectURL(clip);
      a.src = url;
      a.defaultPlaybackRate = rate; // loading a source sets playbackRate back to this
      a.playbackRate = rate;
      a.preservesPitch = true; // slower, not deeper
      (a as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
      for (const type of EVENTS) a.addEventListener(type, onEvent);
      a.play().then(
        () => {
          started = true;
        },
        (e: unknown) => {
          noteBlocked(e);
          done(nameOf(e) === 'AbortError' ? 'paused' : 'failed');
        },
      );
    } catch {
      done('failed');
    }
  });
}

/** Stops the clip that is playing; its play() resolves. */
export function stop(): void {
  if (settle) settle('paused');
  else el?.pause();
}

export function playing(): boolean {
  return settle !== null;
}
