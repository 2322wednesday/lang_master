// @vitest-environment node
// What the screens build on: sizes as text, and following only downloads that have something to do. The rest is tested
// on the screens (me/VoiceSettings.test.tsx, home/VoiceCard.test.tsx).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeCaches, FakeServer, get, pass, record } from './media.fixture';

let recordings: typeof import('./recordings');
let clips: typeof import('./clips');
let server: FakeServer;

/** Opens the app again: nothing in memory, the same storage. */
async function restart() {
  vi.resetModules();
  clips = await import('./clips');
  recordings = await import('./recordings');
}

beforeEach(async () => {
  vi.useFakeTimers();
  server = new FakeServer();
  server.files = record({ 'en-c01': [{ text: 'Fair enough.' }], 'en-t01': [{ text: 'postpone' }], 'ja-u01': [{ text: 'こんばんは', lang: 'ja' }] }).files;
  vi.stubGlobal('fetch', server.fetch);
  vi.stubGlobal('caches', new FakeCaches());
  vi.stubGlobal('navigator', { onLine: true });
  await restart();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('formatMb', () => {
  it.each([
    [0, '0MB'],
    [1, '0.1MB'],
    [449_000, '0.4MB'],
    [9_440_000, '9.4MB'],
    [9_949_000, '9.9MB'],
    [9_950_000, '10MB'],
    [38_400_000, '38MB'],
    [128_600_000, '129MB'],
  ])('%i bytes → %s', (bytes, text) => expect(recordings.formatMb(bytes)).toBe(text));
});

describe('a download that the app starts by itself', () => {
  it('is followed from its start to its end', async () => {
    const seen: string[] = [];
    recordings.useRecordings.subscribe((s) => seen.push(s.busy ? 'busy' : 'quiet'));
    await get(clips.startClips(() => true));
    await pass(10);
    expect([...new Set(seen)]).toEqual(['busy', 'quiet']);
    expect(recordings.useRecordings.getState()).toMatchObject({ status: { total: 3, have: 3 }, busy: false, error: null });
  });

  it('leaves the screens alone when there is nothing new', async () => {
    await get(clips.downloadAll());
    await restart();
    let reports = 0;
    clips.subscribeDownload(() => reports++);
    const busy: boolean[] = [];
    recordings.useRecordings.subscribe((s) => busy.push(s.busy));
    await get(clips.startClips(() => true));
    await pass(10);
    expect(reports).toBeGreaterThan(0); // it did look
    expect(busy).not.toContain(true);
    expect(recordings.useRecordings.getState().news).toBeNull();
  });
});
