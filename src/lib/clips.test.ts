// @vitest-environment node
// (jsdom has a Blob of its own, which Response does not know)
// Where a recorded line comes from and what happens when it cannot be had: memory → downloaded pack → stored clip →
// just its bytes from the server; offline, slow, missing or damaged → null, so the device voice takes over.
// Then the session prefetch, "모두 저장하기" and cleaning up after a deploy.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioStatus } from './clips';
import { FakeCaches, FakeServer, get, heardIn, pass, record, type FakeLine } from './media.fixture';

const PACKS = 'lm-audio-packs';
const CLIPS = 'lm-audio-clips';
/** the packs on the phone (without the index that is kept next to them) */
const packs = () => storage.files(PACKS).filter((f) => f.endsWith('.bin'));
const LINES: Record<string, FakeLine[]> = {
  'en-c01': [
    { text: 'Fair enough.' },
    { text: 'Sounds good.', voice: 'f1', plain: true },
    { text: 'Sounds good.', voice: 'm1' },
  ],
  'ja-u01': [
    { text: 'こんばんは', lang: 'ja', voice: 'm1', plain: true },
    { text: 'こんばんは', lang: 'ja', voice: 'f1' },
  ],
  'en-t01': [{ text: 'We postponed the launch.' }, { text: 'postpone' }],
};

let clips: typeof import('./clips');
let server: FakeServer;
let storage: FakeCaches;

/** Opens the app again: nothing in memory, the same storage. */
async function restart() {
  vi.resetModules();
  clips = await import('./clips');
}
function publish(r: ReturnType<typeof record>) {
  server.files = r.files;
}

beforeEach(async () => {
  vi.useFakeTimers();
  server = new FakeServer();
  storage = new FakeCaches();
  publish(record(LINES));
  vi.stubGlobal('fetch', server.fetch);
  vi.stubGlobal('caches', storage);
  vi.stubGlobal('navigator', { onLine: true });
  const local = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, v) });
  await restart();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const line = (text: string, voice?: 'f1' | 'm1' | 'f2', lang: 'en' | 'ja' = 'en') => ({ lang, text, voice });
/** what is heard for a line (null = the device voice has to say it) */
const hear = async (...a: Parameters<typeof line>) => heardIn(await get(clips.clipFor(line(...a))));

describe('looking up a line', () => {
  it('takes the wanted voice, then the usual one', async () => {
    expect(clips.findClip('en', 'Fair enough')).toBeNull(); // no index yet
    await get(clips.ready());
    const length = (text: string, voice?: 'f1' | 'm1' | 'f2') => clips.findClip('en', text, voice)?.offset;
    expect(length('Fair enough')).toBe(0); // the full stop does not matter
    expect(length('Sounds good.', 'm1')).toBeGreaterThan(length('Sounds good.', 'f1')!);
    expect(length('Sounds good.')).toBe(length('Sounds good.', 'f1'));
    expect(length('Sounds good.', 'f2')).toBe(length('Sounds good.', 'f1')); // never recorded in that voice
    expect(length('Sounds bad.')).toBeUndefined();
    expect(clips.findClip('ja', 'Fair enough.')).toBeNull();
    expect(clips.findClip('en', 'constructor')).toBeNull();
    expect(clips.findClip('en', 'Fair enough.')).toMatchObject({ pack: { id: 'en-c01', file: 'en-c01.aaaaaaaa.bin' }, ms: 1000 });
    expect(clips.voices()).toEqual({ en: { f1: { name: 'Test' } } });
  });

  it('knows which languages have recordings', async () => {
    expect(clips.hasClips('en')).toBe(false); // no index yet
    await get(clips.ready());
    expect([clips.hasClips('en'), clips.hasClips('ja')]).toEqual([true, true]);
    publish(record({ 'en-c01': LINES['en-c01'] }));
    await restart();
    await get(clips.ready());
    expect([clips.hasClips('en'), clips.hasClips('ja')]).toEqual([true, false]);
  });

  it('knows no line without an index, asks again later, and never fails', async () => {
    server.files.delete('index.json');
    expect(await hear('Fair enough.')).toBeNull();
    publish(record(LINES));
    expect(await hear('Fair enough.')).toBeNull(); // not again right away
    expect(server.requests).toHaveLength(1);
    await pass(30_000);
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
  });

  it.each([['{"v":2,"packs":[],"keys":{}}'], ['null'], ['<!doctype html>'], ['{"v":1}']])('ignores something else in its place: %s', async (body) => {
    server.files.set('index.json', new TextEncoder().encode(body));
    expect(await get(clips.ready())).toBeNull();
    expect(await hear('Fair enough.')).toBeNull();
    expect(await get(clips.status())).toEqual({ total: 0, have: 0, bytes: 0, bytesHave: 0, clips: 0 });
  });

  it('works with an index without any recordings', async () => {
    publish(record({}));
    expect(await hear('Fair enough.')).toBeNull();
    expect(server.asked()).toEqual([]);
    await get(clips.prefetch([line('Fair enough.')]));
    await get(clips.startClips(() => true));
    expect(server.asked()).toEqual([]);
  });

  it('does not wait long for the index in the first line after a cold start', async () => {
    server.state = 'hang';
    const t = Date.now();
    expect(await hear('Fair enough.')).toBeNull();
    expect(Date.now() - t).toBeLessThan(1600);
  });
});

describe('getting a clip', () => {
  it('fetches just its bytes, then has it in memory, and after a restart in storage', async () => {
    expect(await hear('Sounds good.', 'm1')).toBe('m1|Sounds good.');
    expect(clips.lastSource()).toBe('network');
    const [q] = server.requests.filter((r) => r.file.endsWith('.bin'));
    const c = clips.findClip('en', 'Sounds good.', 'm1')!;
    expect(q.range).toBe(`bytes=${c.offset}-${c.offset + c.length - 1}`);
    expect(await hear('Sounds good.', 'm1')).toBe('m1|Sounds good.');
    expect(clips.lastSource()).toBe('memory');

    await restart();
    vi.stubGlobal('navigator', { onLine: false });
    expect(await hear('Sounds good.', 'm1')).toBe('m1|Sounds good.');
    expect(clips.lastSource()).toBe('clip');
    expect(server.asked()).toHaveLength(1);
    expect(storage.files(CLIPS)).toEqual([`en-c01.aaaaaaaa.bin?bytes=${c.offset}-${c.offset + c.length - 1}`]);
    expect((await get(clips.getClip(c)))!.type).toBe('audio/mpeg');
  });

  it('takes it from a downloaded pack first', async () => {
    expect((await get(clips.downloadAll())).ok).toBe(true);
    await restart();
    server.requests = [];
    expect(await hear('Sounds good.')).toBe('f1|Sounds good.');
    expect(clips.lastSource()).toBe('pack');
    expect(await hear('こんばんは', 'f1', 'ja')).toBe('f1|こんばんは');
    expect(server.asked()).toEqual([]);
  });

  it('a server that ignores ranges (200): keeps the whole pack and cuts the clip out', async () => {
    server.ranges = false;
    expect(await hear('Sounds good.')).toBe('f1|Sounds good.');
    expect(storage.files(PACKS)).toEqual(['en-c01.aaaaaaaa.bin']);
    expect(storage.files(CLIPS)).toEqual([]);
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
    expect(clips.lastSource()).toBe('pack');
    expect(server.asked()).toHaveLength(1);
  });

  it('checks the length of what arrives', async () => {
    const cut = (r: Response, headers = r.headers) => r.arrayBuffer().then((b) => new Response(b.slice(0, -1), { status: r.status, headers }));
    server.tamper = async (r, q) => (q.range ? cut(r) : r);
    expect(await hear('Fair enough.')).toBeNull();
    server.ranges = false;
    expect(await hear('Fair enough.')).toBeNull();
    // the right length, but another part of the file
    server.ranges = true;
    server.tamper = async (r, q) => (q.range ? new Response(await r.arrayBuffer(), { status: 206, headers: { 'Content-Range': 'bytes 5-20/99' } }) : r);
    expect(await hear('Fair enough.')).toBeNull();
    expect([...storage.files(PACKS), ...storage.files(CLIPS)]).toEqual([]);
    // some servers hide the header: the length alone has to do
    server.tamper = async (r, q) => (q.range ? new Response(await r.arrayBuffer(), { status: 206 }) : r);
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
  });

  it('offline: null at once, without a request', async () => {
    await get(clips.ready());
    vi.stubGlobal('navigator', { onLine: false });
    const t = Date.now();
    expect(await hear('Fair enough.')).toBeNull();
    expect(Date.now() - t).toBeLessThan(50);
    expect(server.asked()).toEqual([]);
  });

  it.each([
    ['the connection fails', () => (server.state = 'down')],
    ['the server has a problem', () => (server.tamper = async (r, q) => (q.range ? new Response('', { status: 503 }) : r))],
  ])('%s: null, and the next line asks again', async (_, trouble) => {
    await get(clips.ready());
    trouble();
    expect(await hear('Fair enough.')).toBeNull();
    server.state = 'up';
    server.tamper = null;
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
  });

  it('slow: gives up after 2.5 s (then sooner), but keeps what arrives late', async () => {
    await get(clips.ready());
    server.state = 'hang';
    const t = Date.now();
    expect(await hear('Fair enough.')).toBeNull();
    expect(Date.now() - t).toBeGreaterThanOrEqual(2500);
    expect(Date.now() - t).toBeLessThan(2600);
    const again = Date.now();
    expect(await hear('Sounds good.')).toBeNull();
    expect(Date.now() - again).toBeLessThan(900);
    server.release();
    await pass(10);
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
    expect(clips.lastSource()).toBe('memory');
    expect(server.asked()).toHaveLength(2);
  });

  it('a request that hangs for good is given up, and asked again later', async () => {
    await get(clips.ready());
    server.state = 'hang';
    expect(await hear('Fair enough.')).toBeNull();
    await pass(20_000);
    expect(server.open).toBe(0);
    server.release();
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
  });

  it('two taps on the same line share one request', async () => {
    const both = Promise.all([clips.clipFor(line('Fair enough.')), clips.clipFor(line('Fair enough.'))]);
    expect((await get(both)).every((b) => b)).toBe(true);
    expect(server.asked()).toHaveLength(1);
  });

  it('works without Cache Storage (private mode)', async () => {
    vi.stubGlobal('caches', undefined);
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
    expect(server.asked()).toHaveLength(1);
    expect(await get(clips.status())).toMatchObject({ total: 3, have: 0, clips: 7 });
    expect(await get(clips.downloadAll())).toEqual({ ok: false, message: '이 브라우저에는 음성을 저장할 수 없어요.' });
    await get(clips.clear());
    await get(clips.startClips(() => false));
  });

  it('a storage that never answers holds nobody up: the device voice says it, with or without a recording', async () => {
    storage.open = () => new Promise(() => {});
    await get(clips.ready());
    for (const text of ['Fair enough.', 'A line without any recording.']) {
      const t = Date.now();
      expect(await hear(text)).toBeNull();
      expect(Date.now() - t).toBeLessThan(2600);
    }
  });

  it('works when storage throws or is full', async () => {
    storage.room = 0;
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
    vi.stubGlobal('caches', { open: () => Promise.reject(new Error('SecurityError')), keys: () => Promise.reject(new Error('SecurityError')) });
    expect(await hear('Sounds good.')).toBe('f1|Sounds good.');
    await get(clips.clear());
  });

  it('drops a damaged pack and fetches the clip instead', async () => {
    await (await storage.open(PACKS)).put('/audio/en-c01.aaaaaaaa.bin', new Response('half of it'));
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
    expect(clips.lastSource()).toBe('network');
    expect(storage.files(PACKS)).toEqual([]);
  });

  it('keeps the 120 clips used last in memory', async () => {
    const many = Array.from({ length: 122 }, (_, i): FakeLine => ({ text: `Line ${i}` }));
    publish(record({ many }));
    vi.stubGlobal('caches', undefined);
    for (let i = 0; i < 120; i++) await hear(`Line ${i}`);
    await hear('Line 0'); // used again: stays
    await hear('Line 120');
    server.requests = [];
    expect(await hear('Line 0')).toBe('|Line 0');
    expect(server.asked()).toEqual([]);
    expect(await hear('Line 1')).toBe('|Line 1');
    expect(server.asked()).toHaveLength(1);
  });
});

describe('after a deploy, while the old app version is still open', () => {
  it('404: asks the server for its index and finds the line in the new pack', async () => {
    await get(clips.ready());
    publish(record({ 'en-c01': [{ text: 'A new first line.' }, ...LINES['en-c01']] }, 'bbbbbbbb'));
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
    expect(server.requests.map((r) => r.file)).toEqual(['index.json', 'en-c01.aaaaaaaa.bin', 'index.json?fresh', 'en-c01.bbbbbbbb.bin']);
    // from now on the server's index is used
    expect(await hear('A new first line.')).toBe('|A new first line.');
    expect(server.requests).toHaveLength(5);
  });

  it('404 again and again: one question a minute, never a loop', async () => {
    await get(clips.ready());
    for (const f of [...server.files.keys()]) if (f.endsWith('.bin')) server.files.delete(f);
    for (const text of ['Fair enough.', 'Sounds good.', 'postpone']) expect(await hear(text)).toBeNull();
    expect(server.requests.filter((r) => r.file === 'index.json?fresh')).toHaveLength(1);
  });

  it('the new version is open, but a copy on the way still answers with the old index: its own index helps', async () => {
    const [old, now] = [record(LINES), record({ 'en-c01': [{ text: 'A new first line.' }, ...LINES['en-c01']] }, 'bbbbbbbb')];
    publish(now);
    await get(clips.ready());
    server.files.set('index.json', old.files.get('index.json')!);
    await get(clips.startClips(() => false)); // takes over the old index
    server.requests = [];
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
    expect(server.asked()).toEqual(['en-c01.aaaaaaaa.bin', 'en-c01.bbbbbbbb.bin']);
    expect(await hear('A new first line.')).toBe('|A new first line.'); // the old index does not know this one
    expect(await hear('postpone')).toBeNull(); // only in the old one, and gone
  });

  it('an old version still says a line that the server has dropped, from its own pack', async () => {
    await get(clips.downloadAll());
    await restart();
    await get(clips.ready()); // this version's own index, from the service worker
    publish(record({ 'en-c01': LINES['en-c01'] }, 'bbbbbbbb'));
    await get(clips.startClips(() => false));
    server.requests = [];
    expect(await hear('postpone')).toBe('|postpone');
    expect(clips.lastSource()).toBe('pack');
    expect(server.asked()).toEqual([]);
  });
});

describe('prefetch', () => {
  const all = [line('Fair enough.'), line('Sounds good.', 'f1'), line('Sounds good.', 'm1'), line('こんばんは', 'f1', 'ja'), line('postpone'), line('postpone'), line('no recording')];

  it('fetches what a session needs once, three at a time, behind everything else', async () => {
    await get(clips.prefetch(all));
    expect(server.asked()).toHaveLength(5);
    expect(server.most).toBe(3);
    expect(server.requests.at(-1)!.init).toMatchObject({ priority: 'low' });
    server.requests = [];
    expect(await hear('postpone')).toBe('|postpone');
    await get(clips.prefetch(all));
    expect(server.asked()).toEqual([]);
  });

  it('leaves lines alone whose pack is on the phone', async () => {
    await get(clips.downloadAll());
    await restart();
    server.requests = [];
    await get(clips.prefetch(all));
    expect(server.asked()).toEqual([]);
  });

  it('a line that is needed now joins the request that is on its way', async () => {
    await get(clips.ready());
    server.state = 'hang';
    const p = clips.prefetch([line('Fair enough.')]);
    await pass(10);
    const now = clips.clipFor(line('Fair enough.'));
    await pass(10);
    server.release();
    expect(await heardIn(await get(now))).toBe('|Fair enough.');
    await get(p);
    expect(server.asked()).toHaveLength(1);
  });

  it('gives up after three misses, and at once when offline', async () => {
    const many = Array.from({ length: 30 }, (_, i): FakeLine => ({ text: `Line ${i}` }));
    publish(record({ many }));
    await get(clips.ready());
    server.state = 'down';
    await get(clips.prefetch(many.map((l) => line(l.text))));
    expect(server.asked().length).toBeLessThanOrEqual(5);
  });

  it('a newer session takes over', async () => {
    const many = Array.from({ length: 30 }, (_, i): FakeLine => ({ text: `Line ${i}` }));
    publish(record({ many }));
    await get(clips.ready());
    const old = clips.prefetch(many.slice(0, 20).map((l) => line(l.text)));
    await pass(0);
    await get(clips.prefetch([line('Line 25')]));
    await get(old);
    expect(server.asked().length).toBeLessThan(10);
    expect(await hear('Line 25')).toBe('|Line 25');
  });

  it('preload fetches the next line without counting as heard', async () => {
    await get(clips.ready());
    clips.preload(line('Fair enough.'));
    clips.preload(line('no recording'));
    await pass(10);
    expect(server.asked()).toHaveLength(1);
    expect(clips.lastSource()).toBeNull();
    clips.preload(line('Fair enough.'));
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
    expect(server.asked()).toHaveLength(1);
  });
});

describe('keeping everything on the phone', () => {
  const many = Object.fromEntries(Array.from({ length: 6 }, (_, p) => [`en-t0${p}`, [{ text: `Pack ${p}, line one.` }, { text: `Pack ${p}, line two.` }]]));
  const packBytes = () => [...server.files].filter(([f]) => f.endsWith('.bin')).reduce((n, [, b]) => n + b.length, 0);

  it('downloads two packs at a time and reports the bytes', async () => {
    publish(record(many));
    const seen: AudioStatus[] = [];
    let watched = 0;
    const off = clips.subscribeDownload(() => watched++);
    await get(clips.ready());
    expect(clips.currentDownload()).toBeNull();
    const p = clips.downloadAll({ onProgress: (s) => seen.push({ ...s }) });
    await pass(5);
    expect(server.asked()).toEqual([]); // the server has not even answered yet
    expect(clips.currentDownload()).toMatchObject({ total: 6, bytesHave: 0 });
    expect(await get(p)).toEqual({ ok: true });
    expect(server.most).toBe(2);
    const total = packBytes();
    expect(seen[0]).toEqual({ total: 6, have: 0, bytes: total, bytesHave: 0, clips: 12 });
    expect(seen.at(-1)).toEqual({ total: 6, have: 6, bytes: total, bytesHave: total, clips: 12 });
    expect(seen.map((s) => s.bytesHave)).toEqual(seen.map((s) => s.bytesHave).sort((a, b) => a - b));
    expect(new Set(seen.map((s) => s.bytesHave)).size).toBeGreaterThan(5);
    expect(await get(clips.status())).toEqual(seen.at(-1));
    expect(clips.currentDownload()).toBeNull();
    expect(watched).toBeGreaterThan(seen.length);
    off();
    // nothing left to do
    server.requests = [];
    expect(await get(clips.downloadAll())).toEqual({ ok: true });
    expect(server.asked()).toEqual([]);
  });

  it('can be cancelled; finished packs stay and the next time goes on from there', async () => {
    publish(record(many));
    const stop = new AbortController();
    const p = clips.downloadAll({ signal: stop.signal, onProgress: (s) => s.have >= 2 && stop.abort() });
    expect(await get(p)).toEqual({ ok: false, cancelled: true });
    const have = packs();
    expect(have.length).toBeGreaterThanOrEqual(2);
    expect(have.length).toBeLessThan(6);
    server.requests = [];
    expect(await get(clips.downloadAll())).toEqual({ ok: true });
    expect(server.asked().sort()).toEqual([...server.files.keys()].filter((f) => f.endsWith('.bin') && !have.includes(f)).sort());
  });

  it('an aborted signal downloads nothing', async () => {
    expect(await get(clips.downloadAll({ signal: AbortSignal.abort() }))).toEqual({ ok: false, cancelled: true });
    expect(packs()).toEqual([]);
  });

  it('a pack of the wrong length is not kept, the others are', async () => {
    publish(record(many));
    server.tamper = async (r, q) => (q.file.startsWith('en-t02') ? new Response((await r.arrayBuffer()).slice(3)) : r);
    const r = await get(clips.downloadAll());
    expect(r).toEqual({ ok: false, message: '음성을 다 받지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.' });
    expect(packs()).toHaveLength(5);
    expect(packs().join()).not.toContain('en-t02');
    server.tamper = null;
    expect(await get(clips.downloadAll())).toEqual({ ok: true });
  });

  it('a request that breaks off (the phone was locked, or changed networks) is made again', async () => {
    publish(record(many));
    const broken = new Set<string>();
    server.tamper = (r, q) => {
      if (/en-t0[01]/.test(q.file) && !broken.has(q.file)) {
        broken.add(q.file);
        throw new TypeError('The network connection was lost.');
      }
      return r;
    };
    expect(await get(clips.downloadAll())).toEqual({ ok: true });
    expect(broken.size).toBe(2);
    expect(packs()).toHaveLength(6);
    expect(server.asked()).toHaveLength(8);
  });

  it('is cancelled at once while packs are on their way', async () => {
    publish(record(many));
    await get(clips.ready());
    let result: unknown;
    void clips.downloadAll().then((r) => (result = r));
    await pass(30);
    server.state = 'hang';
    await pass(100);
    expect([server.open, result]).toEqual([2, undefined]);
    clips.cancelDownload();
    await pass(0);
    expect(result).toEqual({ ok: false, cancelled: true });
  });

  it('is cancelled at once, also while it waits to try again', async () => {
    publish(record(many));
    server.tamper = (r, q) => {
      if (q.file.endsWith('.bin')) throw new TypeError('Load failed');
      return r;
    };
    let result: unknown;
    void clips.downloadAll().then((r) => (result = r));
    await pass(200);
    expect([server.asked().length, result]).toEqual([2, undefined]); // both have failed and wait
    clips.cancelDownload();
    await pass(0);
    expect(result).toEqual({ ok: false, cancelled: true });
    await pass(3000);
    expect(server.asked()).toHaveLength(2);
  });

  it('no connection: says so, soon', async () => {
    publish(record(many));
    await get(clips.ready());
    server.state = 'down';
    expect(await get(clips.downloadAll())).toMatchObject({ ok: false, message: expect.stringContaining('인터넷 연결') });
    expect(server.asked().length).toBeLessThanOrEqual(4);
    vi.stubGlobal('navigator', { onLine: false });
    server.requests = [];
    expect(await get(clips.downloadAll())).toMatchObject({ ok: false, message: expect.stringContaining('인터넷 연결') });
    expect(server.requests).toEqual([]);
  });

  it.each(['quota', 'disk'] as const)('no room (%s): says so, and keeps what fitted', async (how) => {
    publish(record(many));
    storage.room = packBytes() / 2;
    storage.full = how;
    const r = await get(clips.downloadAll());
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining('공간이 부족') });
    expect(packs()).toHaveLength(3);
    expect(server.asked().length).toBeLessThan(6);
  });

  it.each(['quota', 'disk'] as const)('single clips from before make room for the packs (%s)', async (how) => {
    storage.full = how;
    publish(record(many));
    await get(clips.prefetch([0, 1, 2, 3].map((n) => line(`Pack ${n}, line one.`))));
    expect(storage.files(CLIPS)).toHaveLength(4);
    storage.room = packBytes() + 5; // for all packs, but not for the clips as well
    expect(await get(clips.downloadAll())).toEqual({ ok: true });
    expect(packs()).toHaveLength(6);
    expect(storage.files(CLIPS)).toEqual([]);
  });

  it('a pack that had to wait for room is asked for once more, too, when its connection breaks off', async () => {
    publish(record({ 'en-c01': LINES['en-c01'] }));
    await get(clips.prefetch(LINES['en-c01'].map((l) => line(l.text, l.voice as 'f1'))));
    const used = [...storage.stores.values()].flatMap((m) => [...m.values()]).reduce((n, e) => n + e.body.length, 0);
    storage.room = used + 1;
    let n = 0;
    server.tamper = async (r, q) => {
      if (q.file.endsWith('.bin') && ++n === 2) throw new TypeError('Load failed');
      return r;
    };
    expect(await get(clips.downloadAll())).toEqual({ ok: true });
    expect(n).toBe(3); // no room; broke off; here
    expect(packs()).toHaveLength(1);
  });

  it('asks the storage for its list only once: Safari reads every byte in it for that', async () => {
    await get(clips.downloadAll());
    await restart();
    storage.listed = {};
    await get(clips.startClips(() => true));
    for (let i = 0; i < 3; i++) {
      await get(clips.prefetch([line('Fair enough.')]));
      expect(await get(clips.status())).toMatchObject({ total: 3, have: 3 });
    }
    expect(await hear('postpone')).toBe('|postpone');
    expect(storage.listed[PACKS]).toBe(1);
    // …and knows what has changed since
    await get(clips.clear());
    expect(await get(clips.status())).toMatchObject({ total: 3, have: 0 });
    await get(clips.downloadAll());
    expect(await get(clips.status())).toMatchObject({ total: 3, have: 3 });
  });

  it('a second caller joins the running download, and either can stop it', async () => {
    publish(record(many));
    const stop = new AbortController();
    const first = clips.downloadAll();
    await pass(5);
    const second = clips.downloadAll({ signal: stop.signal });
    stop.abort();
    expect(await get(Promise.all([first, second]))).toEqual([
      { ok: false, cancelled: true },
      { ok: false, cancelled: true },
    ]);
    expect(new Set(server.asked()).size).toBe(server.asked().length);
  });

  it('cancelDownload stops it, whoever started it; without one it does nothing', async () => {
    publish(record(many));
    clips.cancelDownload();
    const p = clips.downloadAll();
    await pass(5);
    clips.cancelDownload();
    expect(await get(p)).toEqual({ ok: false, cancelled: true });
    expect(clips.currentDownload()).toBeNull();
    expect(await get(clips.downloadAll())).toEqual({ ok: true });
  });

  it('지우기 removes every recording, also while downloading, and nothing of other apps', async () => {
    publish(record(many));
    await (await storage.open('workbox-precache')).put('/index.html', new Response('app'));
    await hear('Pack 1, line one.');
    void clips.downloadAll();
    await pass(5);
    await get(clips.clear());
    expect([...storage.stores.keys()]).toEqual(['workbox-precache']);
    expect(await get(clips.status())).toMatchObject({ have: 0, bytesHave: 0 });
    // and it goes on working
    expect(await hear('Pack 1, line one.')).toBe('|Pack 1, line one.');
  });

  it('after a deploy it downloads the packs the server has now', async () => {
    publish(record(many));
    await get(clips.ready());
    publish(record(many, 'bbbbbbbb'));
    expect(await get(clips.downloadAll())).toEqual({ ok: true });
    expect(packs().every((f) => f.includes('bbbbbbbb'))).toBe(true);
  });

  describe('while the server never answers with its index', () => {
    beforeEach(async () => {
      publish(record(many));
      await get(clips.ready());
      server.state = 'hang';
    });

    it('취소 works at once', async () => {
      let result: unknown;
      void clips.downloadAll().then((r) => (result = r));
      await pass(200);
      expect([clips.currentDownload() !== null, result]).toEqual([true, undefined]);
      clips.cancelDownload();
      await pass(0);
      expect(result).toEqual({ ok: false, cancelled: true });
      expect(clips.currentDownload()).toBeNull();
    });

    it('취소 works at once also when the phone itself is slow', async () => {
      // the tap comes before the download gets as far as asking the server
      const { open } = storage;
      storage.open = async (name: string) => {
        await new Promise((go) => setTimeout(go, 300));
        return open.call(storage, name);
      };
      const p = clips.downloadAll();
      await pass(100);
      clips.cancelDownload();
      expect(await get(p, 1000)).toEqual({ ok: false, cancelled: true });
    });

    it('지우기 does not wait for it', async () => {
      void clips.downloadAll();
      await pass(200);
      let cleared = false;
      void clips.clear().then(() => (cleared = true));
      await pass(100);
      expect(cleared).toBe(true);
    });

    it('the download goes on without the answer after ten seconds', async () => {
      const p = clips.downloadAll();
      await pass(9_000);
      expect(server.asked()).toEqual([]);
      server.state = 'up'; // the packs would come; only the index hangs
      expect(await get(p, 15_000)).toEqual({ ok: true });
    });
  });
});

describe('app start', () => {
  const put = async (cache: string, file: string) => (await storage.open(cache)).put(`/audio/${file}`, new Response('x'));

  it('drops packs and clips of earlier versions, and single clips whose pack is on the phone', async () => {
    await get(clips.downloadAll());
    await put(PACKS, 'en-c01.00000000.bin');
    await put(CLIPS, 'en-c01.00000000.bin?bytes=0-9');
    await put(CLIPS, 'en-c01.aaaaaaaa.bin?bytes=0-9');
    await put('lm-audio-old-format', 'x.bin');
    await (await storage.open('other-app')).put('/other/x', new Response('x'));
    await restart();
    await get(clips.startClips(() => false));
    expect(packs()).toEqual([...server.files.keys()].filter((f) => f.endsWith('.bin')).sort());
    expect(storage.files(CLIPS)).toEqual([]);
    expect([...storage.stores.keys()].sort()).toEqual([CLIPS, PACKS, 'other-app'].sort());
  });

  it('keeps single clips that are still current', async () => {
    await hear('Fair enough.');
    await restart();
    await get(clips.startClips(() => false));
    expect(storage.files(CLIPS)).toHaveLength(1);
  });

  it('an app version that is behind keeps its own packs until it is updated', async () => {
    await get(clips.downloadAll());
    const own = packs();
    // the service worker still serves the index of this version; the server has a new one
    const next = record(LINES, 'bbbbbbbb');
    const shipped = server.files.get('index.json')!;
    server.tamper = async (r, q) => (q.file === 'index.json' ? new Response(shipped) : r);
    publish(next);
    await restart();
    await get(clips.startClips(() => true));
    expect(packs()).toEqual([...own, ...own.map((f) => f.replace('aaaaaaaa', 'bbbbbbbb'))].sort());
    // offline before the update: the old index still finds its packs
    await restart();
    vi.stubGlobal('navigator', { onLine: false });
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
    // after the update only the new ones stay
    server.tamper = null;
    vi.stubGlobal('navigator', { onLine: true });
    await restart();
    await get(clips.startClips(() => true));
    expect(packs()).toEqual(own.map((f) => f.replace('aaaaaaaa', 'bbbbbbbb')));
  });

  it('throws nothing away without the word of the server', async () => {
    await get(clips.downloadAll());
    await put(PACKS, 'en-c01.00000000.bin');
    const before = packs();
    // offline
    await restart();
    vi.stubGlobal('navigator', { onLine: false });
    await get(clips.startClips(() => true));
    expect(packs()).toEqual(before);
    // the server cannot be reached
    vi.stubGlobal('navigator', { onLine: true });
    await restart();
    await get(clips.ready());
    server.state = 'down';
    await get(clips.startClips(() => true));
    expect(packs()).toEqual(before);
    // a deploy that came without its sound
    server.state = 'up';
    await restart();
    const shipped = server.files.get('index.json')!;
    server.tamper = async (r, q) => (q.file === 'index.json' ? new Response(shipped) : r);
    publish(record({}));
    await get(clips.startClips(() => true));
    expect(packs()).toEqual(before);
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
  });

  describe('everything is on the phone, then a deploy with other packs', () => {
    const next = () => record(LINES, 'bbbbbbbb');
    /** The connection goes away with the first new pack on its way. */
    const cutOff = (how: 'offline' | 'no answer') => {
      server.tamper = async (r, q) => {
        if (!q.file.endsWith('.bin')) return r;
        server.state = 'down';
        if (how === 'offline') vi.stubGlobal('navigator', { onLine: false });
        throw new TypeError('Load failed');
      };
    };
    const back = () => {
      server.tamper = null;
      server.state = 'up';
      vi.stubGlobal('navigator', { onLine: true });
    };
    const old = () => packs().filter((f) => f.includes('aaaaaaaa')).length;
    beforeEach(async () => {
      expect(await get(clips.downloadAll())).toEqual({ ok: true });
    });

    describe.each(['offline', 'no answer'] as const)('%s before the new ones are here', (how) => {
      it('the app has not been updated yet: the recordings from before are heard', async () => {
        const shipped = server.files.get('index.json')!;
        const real = server.fetch;
        vi.stubGlobal('fetch', (u: string, init?: RequestInit) => (u.endsWith('index.json') ? Promise.resolve(new Response(shipped)) : real(u, init)));
        publish(next());
        cutOff(how);
        await restart();
        await get(clips.startClips(() => true));
        expect(await hear('Fair enough.')).toBe('|Fair enough.');
        expect(clips.lastSource()).toBe('pack');
        await restart(); // opened again without a connection
        await get(clips.startClips(() => true));
        expect(await hear('Fair enough.')).toBe('|Fair enough.');
      });

      it('the app has been updated: they are kept until the new ones are here', async () => {
        publish(next());
        cutOff(how);
        await restart();
        await get(clips.startClips(() => true));
        expect(old()).toBe(3);
        expect(await hear('Sounds good.', 'm1')).toBe('m1|Sounds good.');
        expect(clips.lastSource()).toBe('pack');
        // opened again, still without a connection (the service worker has the index)
        const shipped = server.files.get('index.json')!;
        await restart();
        vi.stubGlobal('fetch', (u: string, init?: RequestInit) => (u.endsWith('index.json') ? Promise.resolve(new Response(shipped)) : server.fetch(u, init)));
        await get(clips.startClips(() => true));
        expect(await hear('こんばんは', 'f1', 'ja')).toBe('f1|こんばんは');
        expect(old()).toBe(3);
        // the connection is back: the new ones come, then the old ones go
        back();
        await restart();
        await get(clips.startClips(() => true));
        expect(packs()).toEqual([...server.files.keys()].filter((f) => f.endsWith('.bin')).sort());
        await restart();
        vi.stubGlobal('navigator', { onLine: false });
        expect(await hear('Sounds good.', 'm1')).toBe('m1|Sounds good.');
      });
    });

    it('two deploys in a row: the packs that are there still help', async () => {
      publish(next());
      cutOff('no answer');
      await restart();
      await get(clips.startClips(() => true));
      back();
      publish(record(LINES, 'cccccccc'));
      cutOff('no answer');
      await restart();
      await get(clips.startClips(() => true));
      expect(await hear('postpone')).toBe('|postpone');
      expect(old()).toBe(3);
    });

    it('a recording from before is played at once, without asking the server', async () => {
      publish(next());
      cutOff('no answer');
      await restart();
      await get(clips.startClips(() => true));
      back();
      server.requests = [];
      expect(await hear('Fair enough.')).toBe('|Fair enough.');
      expect(server.asked()).toEqual([]);
    });

    it('a download that broke off half way: what is here helps after the next deploy, too', async () => {
      await get(clips.clear());
      await restart();
      let n = 0;
      server.tamper = async (r, q) => {
        if (q.file.endsWith('.bin') && ++n > 2) throw new TypeError('Load failed');
        return r;
      };
      expect(await get(clips.downloadAll())).toMatchObject({ ok: false });
      expect(packs()).toEqual(['en-c01.aaaaaaaa.bin', 'ja-u01.aaaaaaaa.bin']);
      publish(next());
      cutOff('no answer');
      await restart();
      await get(clips.startClips(() => true));
      expect(old()).toBe(2);
      expect(await hear('Fair enough.')).toBe('|Fair enough.');
      expect(await hear('postpone')).toBeNull(); // its pack had not come
    });

    it('no index is left without a pack of its version', async () => {
      const indexes = () => storage.files(PACKS).filter((f) => f.startsWith('index.'));
      for (const v of ['bbbbbbbb', 'cccccccc']) {
        publish(record(LINES, v));
        await restart();
        await get(clips.startClips(() => true));
        expect(packs()).toHaveLength(3);
        expect(indexes()).toHaveLength(1);
      }
    });

    const used = () => [...storage.stores.values()].flatMap((m) => [...m.values()]).reduce((n, e) => n + e.body.length, 0);

    it.each(['quota', 'disk'] as const)('no room for the old and the new ones together (%s): the old ones go, and the new ones come', async (how) => {
      storage.room = used() + 20;
      storage.full = how;
      publish(next());
      await restart();
      await get(clips.startClips(() => true));
      expect(packs()).toEqual(['en-c01.bbbbbbbb.bin', 'en-t01.bbbbbbbb.bin', 'ja-u01.bbbbbbbb.bin']);
      expect(storage.files(PACKS).filter((f) => f.startsWith('index.'))).toHaveLength(1); // the new one, for which there was no room at first
      server.requests = [];
      await restart();
      await get(clips.startClips(() => true));
      expect(server.asked()).toEqual([]); // nothing left to do
      expect(await hear('Sounds good.', 'm1')).toBe('m1|Sounds good.');
    });

    it.each(['quota', 'disk'] as const)('no room even for the new ones alone (%s): they are not fetched again at every start', async (how) => {
      const bigger = (version: string) => record({ ...LINES, 'en-c02': [{ text: 'A long new line. '.repeat(100) }] }, version);
      storage.room = used() + 200; // the longer index fits, the new pack does not
      storage.full = how;
      publish(bigger('bbbbbbbb'));
      await restart();
      await get(clips.startClips(() => true));
      expect(packs()).not.toContain('en-c02.bbbbbbbb.bin');
      expect(await hear('Fair enough.')).toBe('|Fair enough.');
      server.requests = [];
      for (let i = 0; i < 2; i++) {
        await restart();
        await get(clips.startClips(() => true));
      }
      expect(server.asked()).toEqual([]);
      // a tap on the button tries again
      expect(await get(clips.downloadAll())).toMatchObject({ ok: false, message: expect.stringContaining('공간이 부족') });
      expect(server.asked()).toContain('en-c02.bbbbbbbb.bin');
      // and so does the next deploy: its recordings may fit
      publish(record(LINES, 'cccccccc'));
      await restart();
      await get(clips.startClips(() => true));
      expect(packs()).toEqual(['en-c01.cccccccc.bin', 'en-t01.cccccccc.bin', 'ja-u01.cccccccc.bin']);
    });

    it('a line whose first recording came with the deploy is heard offline before the app is updated, too', async () => {
      const shipped = server.files.get('index.json')!; // the service worker has the index of this version
      server.tamper = async (r, q) => (q.file === 'index.json' ? new Response(shipped) : r);
      publish(record({ ...LINES, 'en-c02': [{ text: 'A new line.' }] }, 'bbbbbbbb'));
      await restart();
      await get(clips.startClips(() => true));
      expect(await hear('A new line.')).toBe('|A new line.');
      await restart();
      vi.stubGlobal('navigator', { onLine: false });
      expect(await hear('A new line.')).toBe('|A new line.');
      expect(clips.lastSource()).toBe('pack');
      expect(await hear('A line without any recording.')).toBeNull();
    });

    it('지우기 while the server is slow to answer at the start: they do not come back', async () => {
      await restart();
      await get(clips.ready());
      let keep = true;
      server.state = 'hang';
      const start = clips.startClips(() => keep);
      await pass(3000);
      keep = false;
      await get(clips.clear());
      server.requests = [];
      server.release();
      await get(start);
      expect(packs()).toEqual([]);
      expect(server.asked()).toEqual([]);
    });

    it('someone who no longer keeps everything on the phone gets the space back', async () => {
      publish(next());
      await restart();
      await get(clips.startClips(() => false));
      expect(storage.files(PACKS)).toEqual([]);
    });

    it('지우기 forgets them too', async () => {
      await get(clips.clear());
      expect([...storage.stores.keys()]).toEqual([]);
      vi.stubGlobal('navigator', { onLine: false });
      expect(await hear('Fair enough.')).toBeNull();
    });
  });

  it('fetches new packs only for a learner who keeps everything on the phone', async () => {
    await get(clips.startClips(() => false));
    expect(packs()).toEqual([]);
    await restart();
    await get(clips.startClips(() => true));
    expect(packs()).toHaveLength(3);
  });
});

describe('the list of stored packs and the stored indexes', () => {
  const indexes = () => storage.files(PACKS).filter((f) => f.startsWith('index.'));
  const five = Object.fromEntries([0, 1, 2, 3, 4].map((n) => [`en-t0${n}`, [{ text: `Pack ${n}, line one.` }, { text: `Pack ${n}, line two.` }]]));
  const damage = async (file: string) => (await storage.open(PACKS)).put(`/audio/${file}`, new Response('{"v":1,"packs"'));

  it('a storage that cannot be opened for a moment is asked again: nothing is fetched twice', async () => {
    await get(clips.downloadAll());
    await restart();
    const { open } = storage;
    storage.open = async () => {
      storage.open = open;
      throw new DOMException('Connection lost', 'InvalidStateError');
    };
    expect(await get(clips.status())).toMatchObject({ have: 0 });
    expect(await get(clips.status())).toMatchObject({ have: 3 });
    server.requests = [];
    await get(clips.startClips(() => true));
    expect(server.asked()).toEqual([]);
  });

  it.each(['open', 'match'] as const)('caches.%s() fails once while the older indexes are read: the packs from before the deploy stay', async (what) => {
    await get(clips.downloadAll());
    publish(record(LINES, 'bbbbbbbb'));
    server.tamper = async (r, q) => {
      if (q.file.endsWith('.bin')) throw new TypeError('Load failed'); // the connection is gone before the new packs are here
      return r;
    };
    const { open } = storage;
    let opened = 0;
    let failed = false;
    const trouble = () => {
      failed = true;
      return new DOMException('Connection lost', 'InvalidStateError');
    };
    storage.open = async (name: string) => {
      if (what === 'open' && name === PACKS && ++opened === 2) throw trouble(); // the first one reads the list
      const c = await open.call(storage, name);
      const match = async (r: string | { url: string }) => {
        if (what === 'match' && !failed && String(r).includes('/index.')) throw trouble();
        return c.match(r);
      };
      return { ...c, match };
    };
    await restart();
    await get(clips.startClips(() => true));
    expect(failed).toBe(true);
    vi.stubGlobal('navigator', { onLine: false });
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
  });

  it('a pack that could not be put away does not count as saved: it is fetched once more', async () => {
    const { open } = storage;
    let n = 0;
    server.tamper = async (r, q) => {
      if (q.file.endsWith('.bin') && !n++)
        storage.open = async () => {
          storage.open = open;
          throw new DOMException('Connection lost', 'InvalidStateError');
        };
      return r;
    };
    expect(await get(clips.downloadAll())).toEqual({ ok: true });
    expect(n).toBe(4);
    expect(packs()).toHaveLength(3);
  });

  it('storage trouble while room is made: the download ends and says why', async () => {
    storage.room = [...server.files.get('index.json')!].length + 100;
    const { open } = storage;
    storage.open = async (name: string) => {
      const c = await open.call(storage, name);
      const keys = async () => {
        throw new DOMException('Connection lost', 'InvalidStateError');
      };
      return name === CLIPS ? { ...c, keys } : c;
    };
    expect(await get(clips.downloadAll())).toMatchObject({ ok: false, message: expect.stringContaining('공간이 부족') });
    await pass(3000);
    expect(clips.currentDownload()).toBeNull(); // nobody goes on behind the scenes
  });

  it('another page saves or deletes them: known when the learner is back here', async () => {
    const doc = new EventTarget();
    vi.stubGlobal('document', doc);
    await restart();
    const here = clips;
    await get(here.status());
    await restart();
    const there = clips;
    await get(there.downloadAll());
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(await get(here.status())).toMatchObject({ total: 3, have: 3 });
    server.requests = [];
    expect(await get(here.downloadAll())).toEqual({ ok: true });
    expect(server.asked()).toEqual([]);
    await get(there.clear());
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(await get(here.status())).toMatchObject({ total: 3, have: 0 });
    expect(await get(here.downloadAll())).toEqual({ ok: true });
    expect(packs()).toHaveLength(3);
  });

  it('the index comes before the packs: those of a download that was cut short can be used', async () => {
    publish(record(five));
    let n = 0;
    server.tamper = async (r, q) => (q.file.endsWith('.bin') && ++n > 2 ? new Promise<Response>(() => {}) : r); // the app is closed here
    void clips.downloadAll();
    await pass(1000);
    expect(packs()).toHaveLength(2);
    expect(indexes()).toHaveLength(1);
  });

  it('also on a full phone', async () => {
    await get(clips.downloadAll());
    const shipped = server.files.get('index.json')!;
    storage.room = [...storage.stores.get(PACKS)!.values()].reduce((n, e) => n + e.body.length, 0) + 20;
    let n = 0;
    server.tamper = async (r, q) => {
      if (q.file === 'index.json') return new Response(shipped);
      return q.file.endsWith('.bin') && ++n > 3 ? new Promise<Response>(() => {}) : r; // the app is closed here
    };
    publish(record(LINES, 'bbbbbbbb'));
    await restart();
    void clips.startClips(() => true);
    await pass(30_000);
    expect(packs()).toContain('ja-u01.bbbbbbbb.bin');
    await restart();
    vi.stubGlobal('navigator', { onLine: false });
    expect(await hear('こんばんは', 'f1', 'ja')).toBe('f1|こんばんは');
  });

  it('지우기 stops a running download', async () => {
    publish(record(five));
    void clips.downloadAll();
    await pass(30);
    await get(clips.clear());
    expect(clips.currentDownload()).toBeNull();
    server.requests = [];
    await pass(3000);
    expect(server.asked()).toEqual([]);
  });

  it('deploys that change one pack each leave one index, not one per deploy', async () => {
    for (let n = 1; n <= 4; n++) {
      const v = record({ ...five, 'en-t00': [{ text: 'Pack 0, line one.' }, { text: `Pack 0, take ${n}.` }] });
      const file = `en-t00.0000000${n}.bin`; // packs are named by their content: only this one is new
      v.files.set(file, v.files.get('en-t00.aaaaaaaa.bin')!);
      v.files.delete('en-t00.aaaaaaaa.bin');
      v.index.packs[0].file = file;
      v.files.set('index.json', new TextEncoder().encode(JSON.stringify(v.index)));
      publish(v);
      await restart();
      await get(clips.startClips(() => true));
    }
    expect(packs()).toHaveLength(5);
    expect(indexes()).toHaveLength(1);
  });

  it('a damaged index does not hide a good one', async () => {
    await damage('index.zzz.json');
    await get(clips.downloadAll());
    publish(record(LINES, 'bbbbbbbb'));
    server.tamper = async (r, q) => {
      if (q.file.endsWith('.bin')) throw new TypeError('Load failed');
      return r;
    };
    await restart();
    await get(clips.startClips(() => true));
    expect(await hear('Fair enough.')).toBe('|Fair enough.');
  });

  it('the index in use is written again when it is damaged', async () => {
    await get(clips.downloadAll());
    const [file] = indexes();
    await damage(file);
    await restart();
    await get(clips.startClips(() => true));
    const e = storage.stores.get(PACKS)!.get(`https://app.test/audio/${file}`);
    expect(e && JSON.parse(new TextDecoder().decode(e.body)).v).toBe(1);
  });
});
