// @vitest-environment node
// speak() and speakLines(): the recording when there is one, else the device voice — whatever goes wrong with a clip,
// the line is heard — and a promise that settles when it is over (the response clock waits for it). Runs on the real
// clips.ts and player.ts; <audio>, storage, the server and the device voice are fakes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../types/state';
import { FakeAudio, FakeCaches, FakeServer, FakeSpeech, FakeUtterance, get, heardIn, pass, record } from './media.fixture';

const store = vi.hoisted(() => ({ settings: {} as Partial<Settings> }));
vi.mock('../state/store', () => ({ useStore: { getState: () => store } }));

let tts: typeof import('./tts');
let clips: typeof import('./clips');
let server: FakeServer;
let device: FakeSpeech;
/** the clip behind each blob: URL */
let blobs: Map<string, Blob>;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  FakeAudio.all = [];
  FakeAudio.mode = 'play';
  blobs = new Map();
  server = new FakeServer();
  device = new FakeSpeech();
  store.settings = { voiceMode: 'natural', clipRate: { en: 1, ja: 1 }, ttsRate: { en: 1, ja: 0.9 }, voiceURI: {} };
  server.files = record({
    'en-c01': [{ text: 'Fair enough.' }, { text: 'Sounds good.', voice: 'f1', plain: true }, { text: 'Sounds good.', voice: 'm1' }, { text: 'See you.' }],
    'ja-u01': [{ text: '一つください。', lang: 'ja' }],
  }).files;
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('caches', new FakeCaches());
  vi.stubGlobal('fetch', server.fetch);
  vi.stubGlobal('speechSynthesis', device);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
    const url = `blob:${blobs.size}`;
    blobs.set(url, b as Blob);
    return url;
  });
  tts = await import('./tts');
  clips = await import('./clips');
  await get(clips.ready());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const audio = () => FakeAudio.last;
/** the recordings that were played, as "voice|text" */
const recordings = () => Promise.all((FakeAudio.all[0]?.played ?? []).filter((s) => s.startsWith('blob:')).map((s) => heardIn(blobs.get(s)!)));
/** whether a promise has settled by now */
const over = async (p: Promise<void>) => {
  let done = false;
  void p.then(() => (done = true));
  await pass(0);
  return done;
};

describe('speak', () => {
  it('plays the recording, and settles when it has ended', async () => {
    const p = tts.speak('Fair enough', 'en');
    await pass(30);
    expect(await recordings()).toEqual(['|Fair enough.']);
    expect([tts.isSpeaking(), await over(p)]).toEqual([true, false]);
    audio().finish();
    expect([await over(p), tts.isSpeaking()]).toEqual([true, false]);
    expect(device.said).toEqual([]);
    expect(clips.lastSource()).toBe('network');
  });

  it('plays the speaker’s own recording when a voice is named', async () => {
    void tts.speak('Sounds good.', 'en', { voice: 'm1' });
    await pass(30);
    void tts.speak('Sounds good.', 'en');
    await pass(30);
    expect(await recordings()).toEqual(['m1|Sounds good.', 'f1|Sounds good.']);
  });

  it('speeds: the learner’s own for recordings, slower with 🐢, and another one for the device voice', async () => {
    store.settings.clipRate = { en: 1.1, ja: 0.8 };
    const rate = async (...a: Parameters<typeof tts.speak>) => {
      void tts.speak(...a);
      await pass(30);
      return audio().playbackRate;
    };
    expect(await rate('Fair enough.', 'en')).toBe(1.1);
    expect(await rate('Fair enough.', 'en', { slow: true })).toBeCloseTo(0.825);
    expect(await rate('一つください。', 'ja')).toBe(0.8);
    expect(await rate('一つください。', 'ja', { slow: true })).toBeCloseTo(0.6);
    expect(await rate('Fair enough.', 'en', { rate: 0.9 })).toBe(0.9);
    expect(await rate('Fair enough.', 'en', { rate: 0.2 })).toBe(0.5);

    store.settings.voiceMode = 'device';
    void tts.speak('一つください。', 'ja', { slow: true });
    await pass(100);
    expect(device.said[0]).toMatchObject({ text: '一つください。', lang: 'ja-JP', voice: { voiceURI: 'ja' } });
    expect(device.said[0].rate).toBeCloseTo(0.63);
  });

  it('a line without a recording is said by the device voice, cleaned of the marks for the eye', async () => {
    const p = tts.speak('〜を{見|み}る', 'ja');
    await pass(100);
    expect(device.texts()).toEqual(['を見る']);
    expect(clips.lastSource()).toBe('device');
    expect([tts.isSpeaking(), await over(p)]).toEqual([true, false]);
    device.finish();
    expect(await over(p)).toBe(true);
    expect(FakeAudio.all).toEqual([]);
  });

  it('기기 음성: never asks for a recording', async () => {
    store.settings.voiceMode = 'device';
    void tts.speak('Fair enough.', 'en');
    void tts.speakLines(['Fair enough.', 'See you.'], 'en');
    await pass(200);
    expect(device.texts()).toEqual(['Fair enough.']);
    expect(server.asked()).toEqual([]);
    expect(FakeAudio.all).toEqual([]);
  });

  it.each<[string, () => void, number]>([
    ['it cannot be decoded', () => queueMicrotask(function wait() { FakeAudio.last?.played.length ? FakeAudio.last.fail() : setTimeout(wait, 10); }), 200],
    ['iOS wants a tap first', () => (FakeAudio.mode = 'blocked'), 200],
    ['it never starts', () => (FakeAudio.mode = 'hang'), 3500],
    ['there is no <audio>', () => vi.stubGlobal('Audio', undefined), 200],
    ['the server does not have it', () => [...server.files.keys()].forEach((f) => server.files.delete(f)), 200],
    ['the server sends something else', () => (server.tamper = async () => new Response('?', { status: 206 })), 200],
    ['the connection fails', () => (server.state = 'down'), 200],
    ['the phone is offline', () => vi.stubGlobal('navigator', { onLine: false }), 200],
    ['the connection is too slow', () => (server.state = 'hang'), 2700],
    ['the storage is broken', () => { vi.stubGlobal('caches', { open: () => Promise.reject(new Error('no')) }); server.state = 'down'; }, 200],
  ])('the device voice says it when %s', async (_, trouble, within) => {
    trouble();
    const p = tts.speak('Fair enough.', 'en');
    await pass(within);
    expect(device.texts()).toEqual(['Fair enough.']);
    expect(await over(p)).toBe(false);
    device.finish();
    expect(await over(p)).toBe(true);
  });

  it('a newer call wins while the first is still being fetched: only the newer one is heard', async () => {
    const first = tts.speak('Fair enough.', 'en');
    const second = tts.speak('See you.', 'en');
    expect(await over(first)).toBe(true); // right away, not when its clip is there
    await pass(100);
    expect(await recordings()).toEqual(['|See you.']);
    expect(await over(second)).toBe(false);
    audio().finish();
    expect(await over(second)).toBe(true);
    expect(device.said).toEqual([]);
  });

  it('also when the first is slow and would fall back to the device voice', async () => {
    server.state = 'hang';
    void tts.speak('Fair enough.', 'en');
    await pass(100);
    void tts.speak('no recording of this', 'en');
    await pass(4000);
    expect(device.texts()).toEqual(['no recording of this']);
  });

  it('a newer call stops a recording that is playing, and one of the device voice', async () => {
    const first = tts.speak('Fair enough.', 'en');
    await pass(100);
    const second = tts.speak('no recording of this', 'en');
    expect(audio().paused).toBe(true);
    expect(await over(first)).toBe(true);
    await pass(100);
    expect(device.texts()).toEqual(['no recording of this']);
    const third = tts.speak('See you.', 'en');
    expect(device.speaking).toBe(false);
    expect(await over(second)).toBe(true);
    await pass(100);
    expect(await recordings()).toEqual(['|Fair enough.', '|See you.']);
    expect(await over(third)).toBe(false);
  });

  it.each([
    ['while it is fetched', 5],
    ['while it plays', 200],
  ])('stopSpeaking() %s: silence, and the promise settles', async (_, ms) => {
    const p = tts.speak('Fair enough.', 'en');
    await pass(ms);
    tts.stopSpeaking();
    expect([await over(p), tts.isSpeaking()]).toEqual([true, false]);
    await pass(5000);
    expect((await recordings()).length).toBe(ms > 100 ? 1 : 0);
    expect(device.said).toEqual([]);
  });

  it('a call or the lock screen ends the line; the device voice does not repeat it', async () => {
    const p = tts.speak('Fair enough.', 'en');
    await pass(100);
    audio().interrupt();
    expect(await over(p)).toBe(true);
    await pass(5000);
    expect(device.said).toEqual([]);
  });

  it('settles even when iOS never says that the clip has ended', async () => {
    const p = tts.speak('Fair enough.', 'en');
    await pass(100);
    audio().currentTime = 1.4;
    await pass(2000);
    expect(await over(p)).toBe(true);
    expect(device.said).toEqual([]);
  });

  it('settles when there is nothing to say, and when there is no voice at all', async () => {
    expect(await over(tts.speak('  ', 'en'))).toBe(true);
    vi.stubGlobal('speechSynthesis', undefined);
    Reflect.deleteProperty(globalThis, 'speechSynthesis');
    expect(tts.ttsSupported()).toBe(false);
    await get(tts.speak('no recording of this', 'en'), 500);
    // a recording needs no device voice
    void tts.speak('Fair enough.', 'en');
    await pass(100);
    expect(await recordings()).toEqual(['|Fair enough.']);
    tts.stopSpeaking();
  });

  it('gives long texts to the device voice sentence by sentence', async () => {
    const long = Array.from({ length: 6 }, (_, i) => `This is sentence number ${i} of a rather long passage.`).join(' ');
    const p = tts.speak(long, 'en');
    await pass(100);
    expect(device.said).toHaveLength(1);
    device.finish();
    await pass(10);
    expect(device.said).toHaveLength(2);
    device.finish();
    expect(await over(p)).toBe(true);
    expect(device.texts().join('')).toBe(long);
  });
});

describe('speakLines', () => {
  const dialogue = [{ text: 'Sounds good.', voice: 'f1' as const }, { text: 'Fair enough.', voice: 'm1' as const }, { text: 'Sounds good.', voice: 'm1' as const }];

  it('says the lines in order, each in its voice, with only the pause between them', async () => {
    const p = tts.speakLines(dialogue, 'en', { gapMs: 450 });
    const ends: number[] = [];
    for (let i = 0; i < 3; i++) {
      await pass(500);
      expect(audio().played).toHaveLength(i + 1);
      audio().finish();
      ends.push(Date.now());
    }
    // over with the last line: no pause after it
    expect(await over(p)).toBe(true);
    expect(await recordings()).toEqual(['f1|Sounds good.', '|Fair enough.', 'm1|Sounds good.']);
    for (const i of [0, 1]) {
      const gap = audio().starts[i + 1] - ends[i];
      expect(gap).toBeGreaterThanOrEqual(450);
      expect(gap).toBeLessThanOrEqual(460);
    }
  });

  it('fetches the next line while one plays, not the whole dialogue', async () => {
    void tts.speakLines(dialogue, 'en');
    await pass(100);
    expect(audio().played).toHaveLength(1);
    expect(server.asked()).toHaveLength(2);
    // the connection breaks: the second line is there already
    server.state = 'down';
    audio().finish();
    await pass(400);
    expect(await recordings()).toEqual(['f1|Sounds good.', '|Fair enough.']);
    audio().finish();
    await pass(500);
    expect(device.texts()).toEqual(['Sounds good.']);
  });

  it('mixes recordings and the device voice where recordings are missing, and skips empty lines', async () => {
    const p = tts.speakLines(['Fair enough.', '', 'Nobody recorded this.', 'See you.'], 'en', { gapMs: 100 });
    await pass(100);
    audio().finish();
    await pass(400);
    expect(device.texts()).toEqual(['Nobody recorded this.']);
    device.finish();
    await pass(200);
    audio().finish();
    expect(await over(p)).toBe(true);
    expect(await recordings()).toEqual(['|Fair enough.', '|See you.']);
  });

  it('a call ends the whole dialogue: nobody is listening', async () => {
    const p = tts.speakLines(dialogue, 'en');
    await pass(100);
    audio().interrupt();
    expect(await over(p)).toBe(true);
    await pass(5000);
    expect(audio().played).toHaveLength(1);
    expect(device.said).toEqual([]);
  });

  it.each([
    ['while a line plays', 100, false],
    ['in the pause between two lines', 100, true],
  ])('stopSpeaking() %s: nothing more is said', async (_, ms, finished) => {
    const p = tts.speakLines(dialogue, 'en', { gapMs: 300 });
    await pass(ms);
    if (finished) {
      audio().finish();
      await pass(100);
    }
    tts.stopSpeaking();
    expect(await over(p)).toBe(true);
    await pass(2000);
    expect(audio().played).toHaveLength(1);
  });

  it('nothing to say settles at once', async () => {
    expect(await over(tts.speakLines([], 'en'))).toBe(true);
  });
});

describe('unlockTts', () => {
  it('unlocks the recordings in the first tap, also on a phone without a voice of its own', () => {
    Reflect.deleteProperty(globalThis, 'speechSynthesis');
    tts.unlockTts();
    tts.unlockTts();
    expect(audio().played).toHaveLength(1);
    expect(audio().played[0]).toMatch(/^data:audio\/wav/);
  });

  it('starts no recording when none will be played: that would stop the music of the learner', async () => {
    store.settings.voiceMode = 'device';
    tts.unlockTts();
    expect(FakeAudio.all.flatMap((a) => a.played)).toEqual([]);
    // 자연스러운 음성 again: the next tap unlocks it
    store.settings.voiceMode = 'natural';
    tts.unlockTts();
    expect(audio().played).toHaveLength(1);
    // an app without any recordings
    vi.resetModules();
    FakeAudio.all = [];
    server.files = record({}).files;
    clips = await import('./clips');
    tts = await import('./tts');
    await get(clips.ready());
    tts.unlockTts();
    expect(FakeAudio.all.flatMap((a) => a.played)).toEqual([]);
  });

  it('the first line right after it is heard', async () => {
    tts.unlockTts();
    const p = tts.speak('Fair enough.', 'en');
    await pass(100);
    expect(await recordings()).toEqual(['|Fair enough.']);
    audio().finish();
    expect(await over(p)).toBe(true);
    expect(device.said).toEqual([]);
  });
});
