// Text-to-speech on top of the Web Speech API (speechSynthesis), hardened for iOS Safari / home-screen PWAs:
// - voices load asynchronously (voiceschanged) → wait briefly, cache per language
// - the first utterance must come from a user gesture → unlock() on first tap
// - cancel() immediately followed by speak() can drop the new utterance → small delay
// - onend sometimes never fires → length-based timeout resolves the promise
import type { Lang } from '../types/content';
import { useStore } from '../state/store';
import { speakable } from './ruby';

const LOCALE: Record<Lang, string> = { en: 'en-US', ja: 'ja-JP' };
/** Higher = preferred. Matches voice names on iOS/macOS/Android/Windows. */
const PREFERRED: Record<Lang, RegExp[]> = {
  ja: [/premium/i, /enhanced|拡張/i, /o-?ren/i, /kyoko/i, /otoya/i, /hattori/i, /google 日本語/i, /nanami|haruka|ayumi/i],
  en: [/premium/i, /enhanced/i, /ava|zoe|evan|nathan|samantha|allison|tom/i, /google us english/i, /aria|jenny|guy/i],
};

let voices: SpeechSynthesisVoice[] = [];
let voicesReady: Promise<void> | null = null;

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
/** Call from the first user gesture (tap) so iOS allows later programmatic speech. */
export function unlockTts() {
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

let seq = 0;

export function stopSpeaking() {
  seq++;
  readingSeq++;
  if (ttsSupported()) speechSynthesis.cancel();
}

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

function speakOne(text: string, lang: Lang, voice: SpeechSynthesisVoice | undefined, rate: number, my: number): Promise<void> {
  return new Promise((resolve) => {
    if (my !== seq) return resolve();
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

export interface SpeakOptions {
  /** multiply the user's rate (e.g. 0.7 for the turtle button) */
  slow?: boolean;
  rate?: number;
  /** speak the kana reading instead of the kanji text */
  preferKana?: boolean;
}

let readingSeq = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function speakInternal(text: string, lang: Lang, opts: SpeakOptions): Promise<void> {
  if (!ttsSupported() || !text) return;
  const my = ++seq;
  speechSynthesis.cancel();
  const voice = await pickVoice(lang);
  await sleep(60); // iOS: let cancel() settle
  if (my !== seq) return;
  const base = opts.rate ?? useStore.getState().settings.ttsRate[lang];
  const rate = Math.max(0.5, Math.min(1.5, base * (opts.slow ? 0.7 : 1)));
  for (const part of chunks(speakable(text, opts.preferKana))) {
    if (my !== seq) break;
    await speakOne(part, lang, voice, rate, my);
  }
}

/** Speak target-language text. Resolves when finished (or interrupted by a newer call). */
export function speak(text: string, lang: Lang, opts: SpeakOptions = {}): Promise<void> {
  readingSeq++; // a direct call interrupts any multi-line reading
  return speakInternal(text, lang, opts);
}

/** Speak several lines in order (dialogues, listening questions). */
export async function speakLines(lines: string[], lang: Lang, opts: SpeakOptions & { gapMs?: number } = {}): Promise<void> {
  const token = ++readingSeq;
  for (const line of lines) {
    if (token !== readingSeq) return;
    await speakInternal(line, lang, opts);
    if (token !== readingSeq) return;
    await sleep(opts.gapMs ?? 300);
  }
}

export function isSpeaking(): boolean {
  return ttsSupported() && speechSynthesis.speaking;
}
