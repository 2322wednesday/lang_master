// Speaking practice helpers: speech recognition (when the browser has it) and voice recording (MediaRecorder).
// Both are optional on iOS — every caller must offer a fallback (self-check).
import type { Lang } from '../types/content';
import { plain, kanaReading } from './ruby';

type SR = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function SRCtor(): (new () => SR) | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function recognitionSupported(): boolean {
  return !!SRCtor();
}

export interface RecognitionHandle {
  /** resolves with the alternatives heard (best first); rejects with an error code */
  result: Promise<string[]>;
  stop(): void;
}

/** Listen once. Start only from a user gesture. */
export function recognizeOnce(lang: Lang, timeoutMs = 9000): RecognitionHandle {
  const Ctor = SRCtor();
  if (!Ctor) return { result: Promise.reject(new Error('unsupported')), stop() {} };
  const rec = new Ctor();
  rec.lang = lang === 'ja' ? 'ja-JP' : 'en-US';
  rec.interimResults = false;
  rec.maxAlternatives = 5;
  rec.continuous = false;
  let timer: ReturnType<typeof setTimeout>;
  const result = new Promise<string[]>((resolve, reject) => {
    let got: string[] = [];
    rec.onresult = (e) => {
      const r = e.results[0];
      got = Array.from({ length: r.length }, (_, i) => r[i].transcript.trim()).filter(Boolean);
    };
    rec.onerror = (e) => {
      clearTimeout(timer);
      reject(new Error(e.error || 'error'));
    };
    rec.onend = () => {
      clearTimeout(timer);
      if (got.length) resolve(got);
      else reject(new Error('no-speech'));
    };
    timer = setTimeout(() => rec.stop(), timeoutMs);
    try {
      rec.start();
    } catch (err) {
      reject(err as Error);
    }
  });
  return { result, stop: () => rec.stop() };
}

/** Normalize for comparison: lowercase, strip punctuation/space, unify long-vowel marks. */
function normalize(s: string, lang: Lang): string {
  let t = plain(s).toLowerCase();
  t = t.replace(/[\s.,!?;:"'“”‘’。、！？「」『』（）()…\-–—・〜~]/g, '');
  if (lang === 'ja') t = t.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)); // katakana → hiragana
  return t;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** 0..1 similarity between what was heard and the target (best over alternatives and kanji/kana forms). */
export function similarity(heard: string[], target: string, lang: Lang): number {
  const targets = lang === 'ja' ? [normalize(target, lang), normalize(kanaReading(target), lang)] : [normalize(target, lang)];
  let best = 0;
  for (const h of heard) {
    const hn = normalize(h, lang);
    for (const t of targets) {
      const d = levenshtein(hn, t);
      best = Math.max(best, 1 - d / Math.max(hn.length, t.length, 1));
    }
  }
  return best;
}

// ---------------------------------------------------------------- recording

export function recordingSupported(): boolean {
  return typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
}

export interface Recording {
  /** Stops and hands the take over: the caller owns the object URL and revokes it when done. */
  stop(): Promise<{ url: string; blob: Blob }>;
  /** Stops and throws the take away (no object URL is left behind). stop() after cancel() rejects. */
  cancel(): void;
}

/** Start recording from the microphone (call from a user gesture). Max length guards runaway recordings. */
export async function startRecording(maxMs = 15000): Promise<Recording> {
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported?.(t));
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => stream.getTracks().forEach((t) => t.stop());
  let rec: MediaRecorder;
  try {
    rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  } catch (err) {
    release(); // never leave the microphone open
    throw err;
  }
  const parts: Blob[] = [];
  /** stop() was called: the take belongs to the caller */
  let claimed = false;
  let cancelled = false;
  /** URL made when the recorder stopped (the max-length guard can stop it before anyone asks) */
  let made: string | null = null;
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const stopped = new Promise<{ url: string; blob: Blob }>((resolve, reject) => {
    rec.onstop = () => {
      release();
      if (cancelled && !claimed) {
        parts.length = 0;
        reject(new Error('cancelled'));
        return;
      }
      const blob = new Blob(parts, { type: rec.mimeType || type || 'audio/mp4' });
      made = URL.createObjectURL(blob);
      resolve({ blob, url: made });
    };
  });
  stopped.catch(() => {}); // a cancelled take rejects; nobody has to listen
  try {
    rec.start();
  } catch (err) {
    release();
    throw err;
  }
  const guard = setTimeout(() => rec.state !== 'inactive' && rec.stop(), maxMs);
  return {
    stop() {
      if (cancelled) return Promise.reject(new Error('cancelled'));
      claimed = true;
      clearTimeout(guard);
      if (rec.state !== 'inactive') rec.stop();
      return stopped;
    },
    cancel() {
      if (claimed) return; // already handed over
      cancelled = true;
      clearTimeout(guard);
      if (rec.state !== 'inactive') rec.stop();
      release();
      // stopped by the max-length guard before the cancel: nobody will ever use that URL
      if (made) {
        URL.revokeObjectURL(made);
        made = null;
      }
    },
  };
}
