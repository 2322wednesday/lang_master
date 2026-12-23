// Recorded voice clips on this device: which lines have one (audio/index.json) and where the sound comes from —
// memory, a downloaded pack, a clip fetched before, or the server (just the clip's bytes of its pack).
// Nothing here throws or keeps the app waiting for long: without a clip the device voice speaks (lib/tts.ts).
// Packs are named after their content (<pack>.<hash>.bin), so a stored one never goes stale.
import type { Lang } from '../types/content';
import { hashOf, lineKey, type VoiceId } from './spoken';

export interface VoiceInfo {
  name: string;
  model?: string;
  credit?: string;
}

export interface PackInfo {
  id: string;
  lang: Lang;
  file: string;
  bytes: number;
  clips: number;
}

/** public/audio/index.json, written by scripts/audio/build-packs.mjs. */
export interface AudioIndex {
  v: 1;
  voices: Partial<Record<Lang, Partial<Record<VoiceId, VoiceInfo>>>>;
  packs: PackInfo[];
  /** line key → [index of the pack, first byte, bytes, ms] */
  keys: Record<string, [number, number, number, number]>;
}

export interface Clip {
  key: string;
  pack: PackInfo;
  offset: number;
  length: number;
  ms: number;
}

export interface LineRef {
  lang: Lang;
  text: string;
  voice?: VoiceId;
}

/** Where the last line came from (진단): 'device' = the phone's own voice. */
export type AudioSource = 'memory' | 'pack' | 'clip' | 'network' | 'device';

const BASE = `${import.meta.env.BASE_URL}audio/`;
/** Other apps share this origin (github.io): every cache of ours starts with "lm-audio-". */
const PREFIX = 'lm-audio-';
const PACKS = `${PREFIX}packs`;
const CLIPS = `${PREFIX}clips`;
const MIME = 'audio/mpeg';
/** A line waits this long for its clip before the device voice says it… */
const WAIT_MS = 2500;
/** …and only this long while the connection has just proved to be slow. */
const SLOW_WAIT_MS = 800;
const SLOW_FOR_MS = 20_000;
/** A fetch goes on after its line gave up (the clip is there next time), but not for ever. */
const FETCH_LIMIT_MS = 20_000;
const INDEX_LIMIT_MS = 10_000;
const MEMORY_MAX = 120;
/** Next to the packs: the index of each version they come from, named by its content. */
const SAVED = /^index\.\w+\.json$/;
const savedAs = (i: AudioIndex) => `index.${hashOf(JSON.stringify(i))}.json`;

const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

// ---------------------------------------------------------------- index

/** the index that came with this app version (the service worker has it offline) */
let shipped: AudioIndex | null = null;
/** the one in use: the server's, once it has been asked (refresh) */
let index: AudioIndex | null = null;
let loading: Promise<AudioIndex | null> | null = null;
let retryAt = 0;

async function readIndex(res: Response): Promise<AudioIndex | null> {
  const d = (await res.json()) as AudioIndex | null;
  return d?.v === 1 && Array.isArray(d.packs) && d.keys && typeof d.keys === 'object' ? { ...d, voices: d.voices ?? {} } : null;
}

async function fetchIndex(url: string, init?: RequestInit): Promise<AudioIndex | null> {
  const abort = new AbortController();
  const limit = setTimeout(() => abort.abort(), INDEX_LIMIT_MS);
  try {
    const res = await fetch(url, { ...init, signal: abort.signal });
    return res.ok ? await readIndex(res) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(limit);
  }
}

/** Loads the index once. null = not there; a call in half a minute tries again. */
export function ready(): Promise<AudioIndex | null> {
  if (index) return Promise.resolve(index);
  if (!loading) {
    if (Date.now() < retryAt) return Promise.resolve(null);
    loading = fetchIndex(`${BASE}index.json`).then((d) => {
      shipped = d;
      index ??= d;
      loading = null;
      if (!d) retryAt = Date.now() + 30_000;
      return index;
    });
  }
  return loading;
}

/** Voices with their names and credit lines (설정). */
export const voices = (): AudioIndex['voices'] => index?.voices ?? {};
/** The index is here, and there are no recordings at all. */
export const noClips = (): boolean => index !== null && !index.packs.length;
/** There are recordings in this language. */
export const hasClips = (lang: Lang): boolean => !!index?.packs.some((p) => p.lang === lang);

let refreshing: Promise<boolean> | null = null;
let refreshedAt = -Infinity;

/**
 * Takes over the server's index. After a deploy the server only has the new packs, while this app version (until
 * the learner updates it) still names the old ones. The query string goes past the service worker's copy.
 */
function refresh(): Promise<boolean> {
  if (!refreshing) {
    if (Date.now() - refreshedAt < 60_000) return Promise.resolve(false);
    refreshing = fetchIndex(`${BASE}index.json?fresh`, { cache: 'no-cache' }).then((d) => {
      refreshing = null;
      refreshedAt = Date.now();
      if (!d?.packs.length) return false; // unreachable, or a deploy without its sound: keep what works
      index = d;
      return true;
    });
  }
  return refreshing;
}

function clipIn(from: AudioIndex | null, key: string): Clip | null {
  const e = from && Object.hasOwn(from.keys, key) ? from.keys[key] : undefined;
  const pack = e && from!.packs[e[0]];
  return pack ? { key, pack, offset: e[1], length: e[2], ms: e[3] } : null;
}
/** The server's word first; a line it does not know may still be in a pack of this app version. */
const clipAt = (key: string) => clipIn(index, key) ?? clipIn(shipped, key);

/** The recording of a line: in the wanted voice, else in the text's usual one. */
export function findClip(lang: Lang, text: string, voice?: VoiceId): Clip | null {
  return (voice && clipAt(lineKey(lang, text, voice))) || clipAt(lineKey(lang, text));
}

// ---------------------------------------------------------------- storage

/** null: no Cache Storage here (private mode, http, tests) — clips then only live in memory. */
async function open(name: string): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(name);
  } catch {
    return null;
  }
}

const idOf = (c: Clip) => `${c.pack.file}?bytes=${c.offset}-${c.offset + c.length - 1}`;
/** File name of a stored pack or clip. */
const fileOf = (url: string) => new URL(url, 'http://x').pathname.split('/').pop() ?? '';
const respond = (body: Blob, type: string) => new Response(body, { headers: { 'Content-Type': type, 'Content-Length': String(body.size) } });

let saved: Promise<{ file: string; index: AudioIndex }[] | null> | null = null;
/**
 * The indexes of the packs that 모두 저장하기 has put on this phone, the newest first: after a deploy they know the
 * older packs. null: the storage could not be read just now (asked again the next time).
 */
function savedIndexes(): Promise<{ file: string; index: AudioIndex }[] | null> {
  saved ??= (async () => {
    const all: { file: string; index: AudioIndex }[] = [];
    try {
      for (const file of [...(await storedPacks())].filter((f) => SAVED.test(f))) {
        const res = await (await open(PACKS))!.match(BASE + file);
        const own = res && (await readIndex(res).catch(() => null)); // a damaged one is as good as none
        if (own) all.unshift({ file, index: own });
      }
      return all;
    } catch {
      saved = null;
      return null;
    }
  })();
  return saved;
}

/** Clips fetched ahead of need: losing one (storage full) only means fetching it again. */
async function keep(cache: string, path: string, body: Blob, type: string) {
  try {
    if (cache === PACKS) await putPack(path, body, type);
    else await (await open(cache))?.put(BASE + path, respond(body, type));
  } catch {
    /* no room */
  }
}

/** A copy of the clip's bytes: a plain slice would hold the whole pack in memory. */
async function cut(pack: Blob, c: Clip): Promise<Blob> {
  return new Blob([await pack.slice(c.offset, c.offset + c.length).arrayBuffer()], { type: MIME });
}

async function stored(c: Clip): Promise<{ blob: Blob; source: AudioSource } | null> {
  try {
    const packs = await open(PACKS);
    const pack = await (await packs?.match(BASE + c.pack.file))?.blob();
    if (pack?.size === c.pack.bytes) return { blob: await cut(pack, c), source: 'pack' };
    if (pack) await dropPack(c.pack.file); // damaged
    const clip = await (await (await open(CLIPS))?.match(BASE + idOf(c)))?.blob();
    if (clip?.size === c.length) return { blob: new Blob([clip], { type: MIME }), source: 'clip' };
  } catch {
    /* storage trouble: the network still works */
  }
  return null;
}

/** Most recently used last. */
const memory = new Map<string, Blob>();
function remember(id: string, blob: Blob): Blob {
  memory.delete(id);
  memory.set(id, blob);
  if (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value!);
  return blob;
}

// ---------------------------------------------------------------- one clip

/** Fetches a clip's bytes. A server that ignores ranges answers 200 with the whole pack, which is kept instead. */
async function fetchClip(c: Clip, low = false, again = false): Promise<Blob | null> {
  const end = c.offset + c.length - 1;
  const abort = new AbortController();
  const limit = setTimeout(() => abort.abort(), FETCH_LIMIT_MS);
  try {
    const res = await fetch(BASE + c.pack.file, {
      headers: { Range: `bytes=${c.offset}-${end}` },
      cache: 'no-store', // kept in our own cache
      signal: abort.signal,
      ...(low ? { priority: 'low' as const } : {}),
    });
    if (res.status === 206) {
      const part = await res.blob();
      const range = /^bytes (\d+)-(\d+)\//.exec(res.headers.get('Content-Range') ?? '');
      if (part.size !== c.length || (range && (Number(range[1]) !== c.offset || Number(range[2]) !== end))) return null;
      void keep(CLIPS, idOf(c), part, MIME);
      return new Blob([part], { type: MIME });
    }
    if (res.status === 200) {
      const pack = await res.blob();
      if (pack.size !== c.pack.bytes) return null;
      void keep(PACKS, c.pack.file, pack, 'application/octet-stream');
      return await cut(pack, c);
    }
    if (res.status !== 404 || again) return null;
    await refresh();
    // in another pack since a deploy; or the server's index was an old copy, and the one of this version is right
    const other = [index, shipped].map((i) => clipIn(i, c.key)).find((o) => o && o.pack.file !== c.pack.file);
    return other ? await fetchClip(other, low, true) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(limit);
  }
}

/** Clips on their way: a second tap, or a line that prefetch has already asked for, joins in. */
const pending = new Map<string, Promise<{ blob: Blob; source: AudioSource } | null>>();

function load(c: Clip, low = false): Promise<{ blob: Blob; source: AudioSource } | null> {
  const id = idOf(c);
  let p = pending.get(id);
  if (!p) {
    p = (async () => {
      let own = await stored(c);
      // after a deploy the line is in a new pack; until that is here, its recording from before is as good
      for (const from of own ? [] : [shipped, ...((await savedIndexes()) ?? []).map((s) => s.index)]) {
        const old = clipIn(from, c.key);
        if (old && old.pack.file !== c.pack.file) own = await stored(old);
        if (own) break;
      }
      if (own || !online()) return own;
      const blob = await fetchClip(c, low);
      return blob && { blob, source: 'network' as const };
    })()
      .then((got) => {
        if (got) remember(id, got.blob);
        return got;
      })
      .finally(() => pending.delete(id));
    pending.set(id, p);
  }
  return p;
}

let last: AudioSource | null = null;
let slowUntil = 0;

/** Where the last line came from (진단). */
export const lastSource = (): AudioSource | null => last;
export function noteSource(s: AudioSource): void {
  last = s;
}

/** The clip's sound, or null when it cannot be had in time (offline, slow, missing): the caller says it with the device voice. */
export async function getClip(c: Clip, opts: { timeoutMs?: number } = {}): Promise<Blob | null> {
  const known = memory.get(idOf(c));
  if (known) {
    last = 'memory';
    return remember(idOf(c), known);
  }
  const wait = Math.min(opts.timeoutMs ?? WAIT_MS, Date.now() < slowUntil ? SLOW_WAIT_MS : Infinity);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const got = await Promise.race([
    load(c),
    new Promise<'late'>((r) => {
      timer = setTimeout(() => r('late'), wait);
    }),
  ]);
  clearTimeout(timer);
  if (got === 'late') {
    slowUntil = Date.now() + SLOW_FOR_MS;
    return null;
  }
  if (!got) return null;
  if (got.source === 'network') slowUntil = 0; // in time again
  last = got.source;
  return got.blob;
}

/** Fetches the clip of a line that is said next, without playing it. */
export function preload(line: LineRef): void {
  const c = findClip(line.lang, line.text, line.voice);
  if (c && !memory.has(idOf(c))) void load(c);
}

/** The sound of a line, or null (no recording, or not in time). The first line after a cold start waits a moment for the index. */
export async function clipFor(line: LineRef): Promise<Blob | null> {
  if (!index) await Promise.race([ready(), new Promise((r) => setTimeout(r, 1500))]);
  const c =
    findClip(line.lang, line.text, line.voice) ??
    (await Promise.race([savedClip(line), new Promise<null>((r) => setTimeout(() => r(null), SLOW_WAIT_MS))])); // the storage can be slow
  return c && getClip(c);
}

/** A line that got its first recording with a deploy: this app version does not know it before it is updated, but the packs that came since do. */
async function savedClip({ lang, text, voice }: LineRef): Promise<Clip | null> {
  for (const key of voice ? [lineKey(lang, text, voice), lineKey(lang, text)] : [lineKey(lang, text)])
    for (const s of (await savedIndexes()) ?? []) {
      const c = clipIn(s.index, key);
      if (c) return c;
    }
  return null;
}

let prefetchRun = 0;

/** Fetches the clips of a session that are not on the phone yet, a few at a time; a later call takes over. */
export async function prefetch(lines: readonly LineRef[]): Promise<void> {
  const run = ++prefetchRun;
  if (!(await ready())) return;
  const own = await storedPacks();
  const todo = new Map<string, Clip>();
  for (const l of lines) {
    const c = findClip(l.lang, l.text, l.voice);
    if (c && !own.has(c.pack.file) && !memory.has(idOf(c))) todo.set(idOf(c), c);
  }
  const queue = [...todo.values()];
  let failed = 0;
  const next = async () => {
    // three misses: offline or the server has a problem — the lines ask again when they are needed
    while (queue.length && run === prefetchRun && failed < 3) if (!(await load(queue.shift()!, true))) failed++;
  };
  await Promise.all([next(), next(), next()]);
}

// ---------------------------------------------------------------- everything offline

export interface AudioStatus {
  /** packs there are / on this phone */
  total: number;
  have: number;
  bytes: number;
  bytesHave: number;
  /** recordings in all packs */
  clips: number;
}

export interface DownloadResult {
  ok: boolean;
  cancelled?: boolean;
  /** why it stopped, ready to show */
  message?: string;
}

const MESSAGE = {
  quota: '휴대폰에 남은 공간이 부족해서 음성을 다 저장하지 못했어요. 공간을 비우고 다시 시도해 주세요.',
  failed: '음성을 다 받지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.',
  storage: '이 브라우저에는 음성을 저장할 수 없어요.',
};

let packNames: Promise<Set<string>> | null = null;
/** File names in the pack storage, the oldest first. Safari reads every byte in it to answer keys(): asked once, then kept up to date. */
function storedPacks(): Promise<Set<string>> {
  packNames ??= (async () => {
    try {
      const keys = await (await open(PACKS))!.keys();
      return new Set(keys.map((r) => fileOf(r.url)));
    } catch {
      // the storage could not be opened or read just now: asked again the next time
      packNames = null;
      return new Set<string>();
    }
  })();
  return packNames;
}
// another page (a second tab, Safari beside the app) may have saved or deleted packs in the meantime
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => void (document.hidden || (packNames = saved = null)));
/** Every write to and removal from the pack storage goes through these two. */
async function putPack(file: string, body: Blob, type: string): Promise<void> {
  const cache = await open(PACKS);
  if (!cache) throw new Error('the storage cannot be opened');
  try {
    await cache.put(BASE + file, respond(body, type));
    (await storedPacks()).add(file);
  } catch (e) {
    // after a write that failed Safari believes the file is there: a second put would answer "ok" and store nothing
    await cache.delete(BASE + file).catch(() => false);
    throw e;
  }
}
async function dropPack(file: string): Promise<boolean> {
  (await storedPacks()).delete(file);
  return !!(await (await open(PACKS))?.delete(BASE + file));
}

/** How much of the recordings is on this phone. */
export async function status(): Promise<AudioStatus> {
  await ready();
  const packs = index?.packs ?? [];
  const names = await storedPacks();
  const own = packs.filter((p) => names.has(p.file));
  const bytes = (l: PackInfo[]) => l.reduce((n, p) => n + p.bytes, 0);
  return { total: packs.length, have: own.length, bytes: bytes(packs), bytesHave: bytes(own), clips: packs.reduce((n, p) => n + p.clips, 0) };
}

let running: { result: Promise<DownloadResult>; abort: AbortController } | null = null;
let progress: AudioStatus | null = null;
const watchers = new Set<() => void>();

/** The download that is running now (null = none), for useSyncExternalStore with subscribeDownload. */
export const currentDownload = (): AudioStatus | null => progress;
export function subscribeDownload(onChange: () => void): () => void {
  watchers.add(onChange);
  return () => {
    watchers.delete(onChange);
  };
}
function report(p: AudioStatus | null) {
  progress = p;
  for (const w of [...watchers]) w();
}

/** Downloads one pack into the cache, or throws. */
async function savePack(p: PackInfo, signal: AbortSignal, onBytes: (n: number) => void) {
  const res = await fetch(BASE + p.file, { signal, cache: 'no-store', priority: 'low' }); // after the clip of the moment
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const parts: BlobPart[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  if (reader) {
    for (let r = await reader.read(); !r.done; r = await reader.read()) {
      parts.push(r.value);
      size += r.value.byteLength;
      onBytes(Math.min(size, p.bytes));
    }
  } else {
    const all = await res.blob();
    parts.push(all);
    size = all.size;
  }
  if (size !== p.bytes) throw new Error(`${p.file}: ${size} of ${p.bytes} bytes`);
  signal.throwIfAborted();
  await putPack(p.file, new Blob(parts), 'application/octet-stream');
}

const cancelled = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    signal.addEventListener('abort', () => resolve(), { once: true });
  });
const pause = (ms: number, signal: AbortSignal) => Promise.race([new Promise((r) => setTimeout(r, ms)), cancelled(signal)]);

/** Safari's limit is a share of the whole disk: on a full phone the write itself fails, "Failed writing data to the file system". */
const isFull = (e: unknown) => /quota|file system/i.test(`${(e as Error | null)?.name} ${(e as Error | null)?.message}`);

/** The version this phone had no room for: an app start does not fetch it again and again, a tap on the button does. */
const NO_ROOM = 'lm-audio-no-room';
const hadNoRoom = (version: string) => {
  try {
    return localStorage.getItem(NO_ROOM) === version;
  } catch {
    return false;
  }
};
const noteRoom = (version: string) => {
  try {
    localStorage.setItem(NO_ROOM, version);
  } catch {
    /* no storage */
  }
};

/** The phone is full: recordings from before a deploy, and single clips, make room for the wanted packs. false = there were none. */
async function makeRoom(wanted: Set<string>): Promise<boolean> {
  let freed = false;
  try {
    const clips = await open(CLIPS);
    for (const q of (await clips?.keys()) ?? []) freed = (await clips!.delete(q)) || freed;
    for (const file of [...(await storedPacks())]) if (!wanted.has(file)) freed = (await dropPack(file)) || freed;
  } catch {
    /* storage trouble: what is gone is gone, and the download goes on or says that there is no room */
  }
  saved = null;
  return freed;
}

async function downloadPacks(abort: AbortController): Promise<DownloadResult> {
  const cache = await open(PACKS);
  if (!cache) return { ok: false, message: MESSAGE.storage };
  if (!(await ready()) || !online()) return { ok: false, message: MESSAGE.failed };
  report(await status()); // the screen shows at once that it has begun
  await Promise.race([refresh(), cancelled(abort.signal)]); // the packs the server has now
  if (abort.signal.aborted) return { ok: false, cancelled: true };
  const st = await status();
  const wanted = index!;
  const own = await storedPacks();
  const queue = wanted.packs.filter((p) => !own.has(p.file));
  // the index first: packs of a download that breaks off can then be used after the next deploy, too
  const listed = savedAs(wanted);
  const list = async () => {
    if ((await storedPacks()).has(listed)) return;
    await keep(PACKS, listed, new Blob([JSON.stringify(wanted)]), 'application/json');
    saved = null; // read them again
  };
  await list();
  const arriving = new Map<PackInfo, number>();
  const tell = () => report({ ...st, bytesHave: st.bytesHave + [...arriving.values()].reduce((a, b) => a + b, 0) });
  tell();
  let failed = 0;
  let full = false;
  let room: Promise<boolean> | null = null;
  const again = new Set<PackInfo>();
  const moved = new Set<PackInfo>();
  const next = async () => {
    while (queue.length && !abort.signal.aborted && failed < 3) {
      const p = queue.shift()!;
      let broke = false;
      try {
        await savePack(p, abort.signal, (n) => {
          arriving.set(p, n);
          tell();
        });
        st.have++;
        st.bytesHave += p.bytes;
      } catch (e) {
        if (isFull(e)) {
          room ??= makeRoom(new Set([listed, ...wanted.packs.map((x) => x.file)])).then(async (freed) => {
            await list(); // before the packs take the room
            return freed;
          });
          if ((await room) && !moved.has(p)) {
            moved.add(p);
            queue.push(p);
          } else {
            full = true;
            abort.abort(); // the other pack would not fit either
          }
        } else {
          broke = true;
          failed++;
          // a phone that is locked or changes networks cuts off what is on its way: once more, a moment later
          if (!again.has(p)) queue.push(p);
          again.add(p);
        }
      }
      arriving.delete(p);
      tell();
      if (broke && queue.length && failed < 3) await pause(1000, abort.signal);
    }
  };
  await Promise.all([next(), next()]);
  noteRoom(full ? listed : '');
  if (full) return { ok: false, message: MESSAGE.quota };
  if (abort.signal.aborted) return { ok: false, cancelled: true };
  return st.have < st.total ? { ok: false, message: MESSAGE.failed } : { ok: true };
}

/**
 * Keeps every recording on this phone. Finished packs stay when it is cancelled or fails, so the next call goes
 * on from there. A call while a download is running joins it (and aborting either `signal` stops it).
 */
export function downloadAll(opts: { onProgress?: (p: AudioStatus) => void; signal?: AbortSignal } = {}): Promise<DownloadResult> {
  if (!running) {
    const abort = new AbortController();
    const result = downloadPacks(abort)
      .catch((): DownloadResult => ({ ok: false, message: MESSAGE.failed }))
      .finally(() => {
        running = null;
        report(null);
      });
    running = { result, abort };
  }
  const { result, abort } = running;
  const cancel = () => abort.abort();
  const tell = () => progress && opts.onProgress?.(progress);
  const off = subscribeDownload(tell);
  tell();
  if (opts.signal?.aborted) cancel();
  opts.signal?.addEventListener('abort', cancel, { once: true });
  return result.finally(() => {
    off();
    opts.signal?.removeEventListener('abort', cancel);
  });
}

/** Stops the running download, whoever started it (its finished packs stay). */
export function cancelDownload(): void {
  running?.abort.abort();
}

/** Removes every recording from this phone (they are fetched one by one again when needed). */
export async function clear(): Promise<void> {
  if (running) {
    running.abort.abort();
    await running.result;
  }
  memory.clear();
  await dropCaches(() => true);
  saved = packNames = null;
}

async function dropCaches(which: (name: string) => boolean) {
  try {
    if (typeof caches === 'undefined') return;
    for (const name of await caches.keys()) if (name.startsWith(PREFIX) && which(name)) await caches.delete(name);
  } catch {
    /* nothing to clean up */
  }
}

/**
 * Drops packs and clips that neither this app version nor the server names any more (the app needs its own ones
 * offline until the learner updates it), and single clips whose pack has been downloaded since. A learner who keeps
 * everything on the phone also keeps a pack from before a deploy while a line in it has no new recording here yet.
 */
async function cleanUp(offline: boolean) {
  const own = await storedPacks();
  const named = new Set([...(shipped?.packs ?? []), ...(index?.packs ?? [])].map((p) => p.file));
  const before = await savedIndexes();
  if (!before) return; // what the older packs are good for is not known just now: nothing is thrown away
  // the index of the version in use stays (a download may be writing it just now), unless it is there and cannot be read
  const now = index ? savedAs(index) : '';
  if (!own.has(now) || before.some((s) => s.file === now)) named.add(now);
  if (offline) {
    const packHere = (from: AudioIndex | null, key: string) => {
      const file = clipIn(from, key)?.pack.file;
      return file && own.has(file) ? file : undefined;
    };
    for (const key of before.length ? Object.keys(index?.keys ?? {}) : []) {
      if (packHere(index, key)) continue;
      const s = before.find((x) => packHere(x.index, key));
      if (s) named.add(s.file).add(packHere(s.index, key)!);
    }
  }
  await dropCaches((name) => name !== PACKS && name !== CLIPS);
  try {
    for (const file of [...own]) if (!named.has(file)) await dropPack(file);
    const clips = await open(CLIPS);
    for (const r of (await clips?.keys()) ?? []) if (!named.has(fileOf(r.url)) || own.has(fileOf(r.url))) await clips!.delete(r);
  } catch {
    /* next start */
  }
}

/**
 * App start: asks the server what is current, then cleans up — without its answer (offline, a deploy without
 * sound) nothing is thrown away. `offline`: does the learner keep everything on the phone? Then packs that are new
 * since the last start are fetched. It is asked anew at each step: they may change their mind while the server is slow.
 */
export async function startClips(offline: () => boolean): Promise<void> {
  if (!(await ready()) || !online() || !(await refresh())) return;
  await cleanUp(offline());
  if (offline() && !hadNoRoom(savedAs(index!)) && (await downloadAll()).ok) await cleanUp(true);
}
