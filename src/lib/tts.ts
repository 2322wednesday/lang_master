// What the app says out loud. Recorded voices come first (settings.voiceMode 'natural', lib/clips.ts + lib/player.ts);
// a line without a recording, or one that cannot be fetched or played in time, is said by the device voice, so the
// app is never silent because of a clip.
// The device voice is the Web Speech API (speechSynthesis), hardened for iOS Safari / home-screen PWAs:
// - voices load asynchronously (voiceschanged) → wait briefly, cache per language
// - the first utterance must come from a user gesture → unlock() on first tap
// - cancel() immediately followed by speak() can drop the new utterance → small delay
// - onend sometimes never fires → length-based timeout resolves the promise
import type { Lang } from '../types/content';
import { useStore } from '../state/store';
import { clipFor, noClips, noteSource, preload } from './clips';
import { play, playing, stop, unlock } from './player';
import { spokenText, textOf, voiceOf, type Line, type VoiceId } from './spoken';

const LOCALE: Record<Lang, string> = { en: 'en-US', ja: 'ja-JP' };
/** Higher = preferred. Matches voice names on iOS/macOS/Android/Windows. */
const PREFERRED: Record<Lang, RegExp[]> = {
  ja: [/premium/i, /enhanced|拡張/i, /o-?ren/i, /kyoko/i, /otoya/i, /hattori/i, /google 日本語/i, /nanami|haruka|ayumi/i],
  en: [/premium/i, /enhanced/i, /ava|zoe|evan|nathan|samantha|allison|tom/i, /google us english/i, /aria|jenny|guy/i],
};
/** 🐢: recordings are slowed a little less than the device voice (they sound worse when stretched). */
const SLOW_CLIP = 0.75;
const SLOW_DEVICE = 0.7;

let voices: SpeechSynthesisVoice[] = [];
let voicesReady: Promise<void> | null = null;

/** The device has a voice of its own (recorded voices need none: see lib/clips.ts). */
export function ttsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

function loadVoices(): Promise<void> {
  if (!ttsSupported()) return Promise.resolve();
  if (voicesReady) return voicesReady;
  voicesReady = new Promise<void>((resolve) => {
    const grab = () => {
      voices = speechSynthesis.getVoices();
      return voices.length > 0;
    };
    if (grab()) return resolve();
    const done = () => {
      grab();
      resolve();
    };
    speechSynthesis.addEventListener?.('voiceschanged', done, { once: true });
    setTimeout(done, 1500);
  });
  return voicesReady;
}

export async function voicesFor(lang: Lang): Promise<SpeechSynthesisVoice[]> {
  await loadVoices();
  const prefix = lang === 'en' ? 'en' : 'ja';
  return voices.filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith(prefix));
}

function score(v: SpeechSynthesisVoice, lang: Lang): number {
  let s = 0;
  const loc = v.lang.replace('_', '-');
  if (loc === LOCALE[lang]) s += 20;
  PREFERRED[lang].forEach((re, i) => {
    if (re.test(v.name)) s += 40 - i * 3;
  });
  if (v.localService) s += 5; // works offline
  if (/compact|eloquence|novelty|bad news|bells|boing|bubbles|cellos|whisper|zarvox|trinoids|organ|albert|jester|superstar|grandpa|grandma|rocko|shelley|flo|reed|sandy/i.test(v.name)) s -= 100;
  return s;
}

async function pickVoice(lang: Lang): Promise<SpeechSynthesisVoice | undefined> {
  const list = await voicesFor(lang);
  const wanted = useStore.getState().settings.voiceURI[lang];
  const chosen = wanted && list.find((v) => v.voiceURI === wanted);
  if (chosen) return chosen;
  return list.slice().sort((a, b) => score(b, lang) - score(a, lang))[0];
}

let unlocked = false;
/** Call from the first user gesture (tap) so iOS allows later programmatic speech, recorded or not. */
export function unlockTts() {
  if (natural() && !noClips()) unlock();
  if (unlocked || !ttsSupported()) return;
  unlocked = true;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  } catch {
    /* ignore */
  }
  void loadVoices();
}

// ---------------------------------------------------------------- turns

/** Every speak()/speakLines() call is a turn; the newest one has the floor. */
let turn = 0;
let interrupt: () => void = () => {};

/** Silences whatever speaks, or is still being fetched, and settles its promise. */
export function stopSpeaking() {
  turn++;
  stop();
  if (ttsSupported()) speechSynthesis.cancel();
  interrupt();
}

function take(say: (mine: () => boolean) => Promise<void>): Promise<void> {
  stopSpeaking();
  const my = turn;
  // an interrupted caller hears about it at once, not when its clip or its pause is over
  const interrupted = new Promise<void>((resolve) => {
    interrupt = resolve;
  });
  return Promise.race([say(() => my === turn), interrupted]);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clampRate = (r: number) => Math.max(0.5, Math.min(1.5, r));

// ---------------------------------------------------------------- device voice

/** Split long text at sentence boundaries; iOS cuts very long utterances. */
function chunks(text: string): string[] {
  if (text.length <= 180) return [text];
  const parts = text.match(/[^.!?。！？]+[.!?。！？]?\s*/g) ?? [text];
  const out: string[] = [];
  let cur = '';
  for (const p of parts) {
    if ((cur + p).length > 180 && cur) {
      out.push(cur);
      cur = p;
    } else cur += p;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

function speakOne(text: string, lang: Lang, voice: SpeechSynthesisVoice | undefined, rate: number): Promise<void> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang ?? LOCALE[lang];
    if (voice) u.voice = voice;
    u.rate = rate;
    u.pitch = 1;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    // onend is unreliable on iOS: resolve after an estimated duration
    const est = (lang === 'ja' ? 260 : 90) * text.length / Math.max(0.5, rate) + 1500;
    const timer = setTimeout(finish, Math.min(est, 30_000));
    u.onend = finish;
    u.onerror = finish;
    speechSynthesis.speak(u);
  });
}

async function sayWithDevice(text: string, lang: Lang, opts: SpeakOptions, mine: () => boolean): Promise<void> {
  noteSource('device');
  if (!ttsSupported()) return;
  speechSynthesis.cancel();
  const voice = await pickVoice(lang);
  await sleep(60); // iOS: let cancel() settle
  const rate = clampRate((opts.rate ?? useStore.getState().settings.ttsRate[lang]) * (opts.slow ? SLOW_DEVICE : 1));
  for (const part of chunks(text)) {
    if (!mine()) return;
    await speakOne(part, lang, voice, rate);
  }
}

// ---------------------------------------------------------------- speaking

export interface SpeakOptions {
  /** the turtle button: slower than the learner's own speed */
  slow?: boolean;
  /** instead of the speed in the settings */
  rate?: number;
}

const natural = () => useStore.getState().settings.voiceMode !== 'device';

/** false = the phone cut the line off (a call, the lock screen): do not go on with the next one. */
async function sayLine(line: Line, lang: Lang, opts: SpeakOptions, mine: () => boolean): Promise<boolean> {
  const text = spokenText(textOf(line), lang);
  if (!text) return true;
  const clip = natural() ? await clipFor({ lang, text, voice: voiceOf(line) }) : null;
  if (!mine()) return false;
  if (clip) {
    const rate = clampRate((opts.rate ?? useStore.getState().settings.clipRate[lang]) * (opts.slow ? SLOW_CLIP : 1));
    const played = await play(clip, rate);
    if (played !== 'failed') return played === 'ended';
    if (!mine()) return false;
  }
  await sayWithDevice(text, lang, opts, mine);
  return true;
}

/**
 * Speak target-language text. Resolves when finished (or interrupted by a newer call). `voice`: whose recording
 * to play when there are several (dialogue lines).
 */
export function speak(text: string, lang: Lang, opts: SpeakOptions & { voice?: VoiceId } = {}): Promise<void> {
  return take(async (mine) => {
    await sayLine({ text, voice: opts.voice }, lang, opts, mine);
  });
}

/** Speak several lines in order, `gapMs` apart (dialogues, listening questions). */
export function speakLines(lines: readonly Line[], lang: Lang, opts: SpeakOptions & { gapMs?: number } = {}): Promise<void> {
  return take(async (mine) => {
    for (const [i, line] of lines.entries()) {
      if (i) await sleep(opts.gapMs ?? 300);
      if (!mine()) return;
      const said = sayLine(line, lang, opts, mine);
      // fetched while this one plays, so that the pause between them is only the intended one
      const next = lines[i + 1];
      if (next !== undefined && natural()) preload({ lang, text: textOf(next), voice: voiceOf(next) });
      if (!(await said)) return;
    }
  });
}

export function isSpeaking(): boolean {
  return playing() || (ttsSupported() && speechSynthesis.speaking);
}
