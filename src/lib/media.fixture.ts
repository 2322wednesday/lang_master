// Test helpers for recorded voices: an <audio> element, Cache Storage and a web server that behave like the real
// ones where it matters (lib/player.ts, lib/clips.ts, lib/tts.ts). No network, no sound.
import { Blob as NodeBlob } from 'node:buffer';
import { vi } from 'vitest';
import type { Lang } from '../types/content';
import type { AudioIndex } from './clips';
import { lineKey, type VoiceId } from './spoken';

// ---------------------------------------------------------------- time

const turn = setImmediate; // the real one: vi.useFakeTimers() replaces the global
/**
 * Lets `ms` of fake time go by (vi.useFakeTimers). Blobs and responses are read in turns of the real event loop, so
 * these come first in every step: otherwise a time limit would run out before a clip that is right there is read.
 */
export async function pass(ms: number, done: () => boolean = () => false): Promise<void> {
  for (let t = 0; ; t += 10) {
    for (let i = 0; i < 25; i++) await new Promise((r) => turn(r));
    if (done() || t >= ms) return;
    await vi.advanceTimersByTimeAsync(Math.min(10, ms - t));
  }
}
/** Waits for a promise while fake time goes by. */
export async function get<T>(p: Promise<T>, ms = 60_000): Promise<T> {
  let settled = false;
  p.finally(() => (settled = true)).catch(() => {});
  await pass(ms, () => settled);
  if (!settled) throw new Error(`still waiting after ${ms} ms`);
  return p;
}

// ---------------------------------------------------------------- <audio>

export class FakeAudio extends EventTarget {
  static all: FakeAudio[] = [];
  static get last(): FakeAudio {
    return FakeAudio.all[FakeAudio.all.length - 1];
  }
  /** what play() does: start, be refused without a tap, or hang without ever starting */
  static mode: 'play' | 'blocked' | 'hang' = 'play';

  preload = '';
  attributes: Record<string, string> = {};
  paused = true;
  ended = false;
  error: { code: number } | null = null;
  currentTime = 0;
  defaultPlaybackRate = 1;
  playbackRate = 1;
  preservesPitch = false;
  muted = false;
  /** every source that was started, in order, and when */
  played: string[] = [];
  starts: number[] = [];
  private url = '';
  private refuse: ((e: Error) => void) | null = null;

  constructor(src = '') {
    super();
    FakeAudio.all.push(this);
    this.url = src;
  }
  setAttribute(k: string, v: string) {
    this.attributes[k] = v;
  }
  get src() {
    return this.url;
  }
  /** Loading a source ends the previous one without a "pause" event. */
  set src(v: string) {
    this.refuse?.(new DOMException('new source', 'AbortError'));
    this.refuse = null;
    this.url = v;
    this.paused = true;
    this.ended = false;
    this.error = null;
    this.currentTime = 0;
    this.playbackRate = this.defaultPlaybackRate;
  }
  play(): Promise<void> {
    if (FakeAudio.mode === 'blocked') return Promise.reject(new DOMException('tap first', 'NotAllowedError'));
    this.paused = false;
    this.ended = false;
    this.played.push(this.url);
    this.starts.push(Date.now());
    return new Promise((resolve, reject) => {
      this.refuse = reject;
      if (FakeAudio.mode === 'play') queueMicrotask(resolve);
    });
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.refuse?.(new DOMException('paused', 'AbortError'));
    this.refuse = null;
    this.later('pause');
  }
  onpause: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private later(type: 'pause' | 'ended' | 'error') {
    queueMicrotask(() => {
      this[`on${type}`]?.();
      this.dispatchEvent(new Event(type));
    });
  }

  // what the phone does
  /** the clip has been heard to its end */
  finish(ms = 1000) {
    this.currentTime = ms / 1000;
    this.paused = true;
    this.ended = true;
    this.later('pause');
    this.later('ended');
  }
  /** a call, the lock screen, taken-out earphones */
  interrupt() {
    this.pause();
  }
  fail() {
    this.error = { code: 4 };
    this.later('error');
  }
}

// ---------------------------------------------------------------- the device voice

export class FakeUtterance {
  lang = '';
  voice: { voiceURI: string } | null = null;
  rate = 1;
  pitch = 1;
  volume = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly text: string) {}
}

export class FakeSpeech {
  voices = [
    { name: 'Samantha', lang: 'en-US', voiceURI: 'en', localService: true },
    { name: 'Kyoko', lang: 'ja-JP', voiceURI: 'ja', localService: true },
  ];
  /** what it was asked to say (without the silent utterance that unlocks it) */
  said: FakeUtterance[] = [];
  starts: number[] = [];
  private now: FakeUtterance | null = null;

  get speaking() {
    return this.now !== null;
  }
  getVoices() {
    return this.voices;
  }
  speak(u: FakeUtterance) {
    if (u.volume === 0) return;
    this.said.push(u);
    this.starts.push(Date.now());
    this.now = u;
  }
  cancel() {
    const u = this.now;
    this.now = null;
    if (u) queueMicrotask(() => u.onerror?.());
  }
  finish() {
    const u = this.now;
    this.now = null;
    u?.onend?.();
  }
  texts() {
    return this.said.map((u) => u.text);
  }
}

// ---------------------------------------------------------------- Cache Storage

const absolute = (r: string | { url: string }) => new URL(typeof r === 'string' ? r : r.url, 'https://app.test').href;

export class FakeCaches {
  stores = new Map<string, Map<string, { body: Uint8Array<ArrayBuffer>; type: string }>>();
  /** bytes that fit in all caches together */
  room = Infinity;
  /**
   * How a full phone says so: 'quota' = the browser's own limit; 'disk' = Safari when the disk itself is full (measured in WebKit):
   * another error, and from then on it takes the file for stored, so a second put answers "ok" and stores nothing.
   */
  full: 'quota' | 'disk' = 'quota';
  private ghosts = new Set<string>();
  /** how often each cache was asked for its list: Safari reads all of its bytes for that (a third of a second for 41 MB) */
  listed: Record<string, number> = {};

  /** file names (with query) in a cache */
  files(name: string): string[] {
    return [...(this.stores.get(name)?.keys() ?? [])].map((u) => u.split('/').pop()!).sort();
  }
  private used() {
    return [...this.stores.values()].flatMap((m) => [...m.values()]).reduce((n, e) => n + e.body.length, 0);
  }
  async open(name: string) {
    let store = this.stores.get(name);
    if (!store) this.stores.set(name, (store = new Map()));
    const own = store;
    return {
      match: async (r: string | { url: string }) => {
        const e = own.get(absolute(r));
        return e && new Response(e.body, { headers: { 'Content-Type': e.type } });
      },
      put: async (r: string | { url: string }, res: Response) => {
        if (res.status === 206) throw new TypeError('Partial response is unsupported');
        const body = new Uint8Array(await res.arrayBuffer());
        const url = absolute(r);
        if (this.ghosts.has(url)) return;
        if (this.used() + body.length > this.room) {
          if (this.full === 'quota') throw new DOMException('full', 'QuotaExceededError');
          this.ghosts.add(url);
          throw new TypeError('Cache API operation failed: Failed writing data to the file system');
        }
        own.set(url, { body, type: res.headers.get('Content-Type') ?? '' });
      },
      delete: async (r: string | { url: string }) => {
        this.ghosts.delete(absolute(r));
        return own.delete(absolute(r));
      },
      keys: async () => {
        this.listed[name] = (this.listed[name] ?? 0) + 1;
        return [...own.keys()].map((url) => ({ url }));
      },
    };
  }
  async keys() {
    return [...this.stores.keys()];
  }
  async delete(name: string) {
    return this.stores.delete(name);
  }
}

// ---------------------------------------------------------------- server

export interface FakeRequest {
  file: string;
  range: string | null;
  init: RequestInit;
}

export class FakeServer {
  /** file name under audio/ → content */
  files = new Map<string, Uint8Array<ArrayBuffer>>();
  requests: FakeRequest[] = [];
  /** false: like a dev server that answers a range request with the whole file */
  ranges = true;
  /** 'down' = no connection; 'hang' = answers only after release() */
  state: 'up' | 'down' | 'hang' = 'up';
  /** changes an answer on its way */
  tamper: ((r: Response, q: FakeRequest) => Response | Promise<Response>) | null = null;
  /** requests being answered now / at most at the same time */
  open = 0;
  most = 0;
  private waiting: (() => void)[] = [];

  release() {
    this.state = 'up';
    for (const go of this.waiting.splice(0)) go();
  }
  /** names of the files asked for (without the index) */
  asked(): string[] {
    return this.requests.map((r) => r.file).filter((f) => !f.startsWith('index.json'));
  }

  fetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const file = input.replace(/^\/audio\//, '');
    const q: FakeRequest = { file, range: new Headers(init.headers).get('Range'), init };
    this.requests.push(q);
    this.open++;
    this.most = Math.max(this.most, this.open);
    try {
      await new Promise((r) => setTimeout(r, 20));
      if (this.state === 'hang')
        await new Promise<void>((resolve, reject) => {
          this.waiting.push(resolve);
          const stop = () => reject(new DOMException('aborted', 'AbortError'));
          if (init.signal?.aborted) stop();
          init.signal?.addEventListener('abort', stop);
        });
      init.signal?.throwIfAborted();
      if (this.state === 'down') throw new TypeError('Failed to fetch');
      const res = this.answer(q);
      return this.tamper ? await this.tamper(res, q) : res;
    } finally {
      this.open--;
    }
  };

  private answer({ file, range }: FakeRequest): Response {
    const body = this.files.get(file.split('?')[0]);
    if (!body) return new Response('not here', { status: 404 });
    const m = this.ranges && /^bytes=(\d+)-(\d+)$/.exec(range ?? '');
    if (!m) return new Response(body, { status: 200, headers: { 'Content-Length': String(body.length) } });
    const [from, to] = [Number(m[1]), Number(m[2])];
    return new Response(body.slice(from, to + 1), { status: 206, headers: { 'Content-Range': `bytes ${from}-${to}/${body.length}` } });
  }
}

// ---------------------------------------------------------------- recordings

export interface FakeLine {
  text: string;
  lang?: Lang;
  voice?: VoiceId;
  /** the plain key plays it too (default: when it has no voice) */
  plain?: boolean;
}

/** Bytes of a recording: recognisable by its text. */
export const soundOf = (l: FakeLine) => new TextEncoder().encode(`♪${l.voice ?? ''}|${l.text}♪`);
export const heardIn = async (b: Blob | null) => b && new TextDecoder().decode(await b.arrayBuffer()).replace(/♪/g, '');

/** An index and its packs, as build-packs.mjs makes them; `version` goes into the pack names. */
export function record(packs: Record<string, FakeLine[]>, version = 'aaaaaaaa'): { index: AudioIndex; files: Map<string, Uint8Array<ArrayBuffer>> } {
  const index: AudioIndex = { v: 1, voices: { en: { f1: { name: 'Test' } } }, packs: [], keys: {} };
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const [id, lines] of Object.entries(packs)) {
    const parts = lines.map(soundOf);
    let at = 0;
    lines.forEach((l, i) => {
      const lang = l.lang ?? 'en';
      const entry: [number, number, number, number] = [index.packs.length, at, parts[i].length, 1000];
      if (l.voice) index.keys[lineKey(lang, l.text, l.voice)] = entry;
      if (l.plain ?? !l.voice) index.keys[lineKey(lang, l.text)] = entry;
      at += parts[i].length;
    });
    const body = new Uint8Array(at);
    let to = 0;
    for (const p of parts) {
      body.set(p, to);
      to += p.length;
    }
    const file = `${id}.${version}.bin`;
    files.set(file, body);
    index.packs.push({ id, lang: lines[0]?.lang ?? 'en', file, bytes: at, clips: lines.length });
  }
  files.set('index.json', new TextEncoder().encode(JSON.stringify(index)));
  return { index, files };
}

// ---------------------------------------------------------------- a whole phone, for screens

/**
 * Puts all of the above in place for a test in jsdom (vi.unstubAllGlobals() takes it away again). The modules keep
 * what they know, so call vi.resetModules() first and import the screen afterwards.
 */
export function fakePhone(files: FakeServer['files'], { deviceVoices = true, storage = new FakeCaches() } = {}) {
  const server = new FakeServer();
  server.files = files;
  const device = new FakeSpeech();
  if (!deviceVoices) device.voices = [];
  const blobs = new Map<string, Blob>();
  FakeAudio.all = [];
  FakeAudio.mode = 'play';
  vi.stubGlobal('fetch', server.fetch);
  vi.stubGlobal('caches', storage);
  vi.stubGlobal('Blob', NodeBlob); // jsdom has its own, which Response does not know
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('speechSynthesis', device);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL(b: Blob) {
        blobs.set(`blob:${blobs.size}`, b);
        return `blob:${blobs.size - 1}`;
      }
      static override revokeObjectURL() {}
    },
  );
  return {
    server,
    storage,
    device,
    /** the recordings that were played, as "voice|text" */
    heard: () => Promise.all((FakeAudio.all[0]?.played ?? []).filter((s) => s.startsWith('blob:')).map((s) => heardIn(blobs.get(s)!))),
  };
}
