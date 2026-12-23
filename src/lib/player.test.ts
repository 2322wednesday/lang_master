// @vitest-environment node
// One <audio> element for every clip: unlocked by a tap, started by code later, and never left hanging when iOS
// swallows "ended", pauses it for a call or never starts it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAudio } from './media.fixture';

const clip = new Blob(['♪'], { type: 'audio/mpeg' });
const made: string[] = [];
const revoked: string[] = [];
let player: typeof import('./player');

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  FakeAudio.all = [];
  FakeAudio.mode = 'play';
  made.length = revoked.length = 0;
  vi.stubGlobal('Audio', FakeAudio);
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    made.push(`blob:${made.length + 1}`);
    return made[made.length - 1];
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => void revoked.push(u));
  player = await import('./player');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
/** the state of a promise without waiting for it */
async function now<T>(p: Promise<T>): Promise<T | 'pending'> {
  await tick();
  return Promise.race([p, Promise.resolve('pending' as const)]);
}
/** the position moves on for `ms`, as in real playback */
async function run(a: FakeAudio, ms: number) {
  for (let t = 0; t < ms; t += 250) {
    a.currentTime += 0.25;
    await tick(250);
  }
}

describe('unlock', () => {
  it('starts a moment of silence in the first tap, once', () => {
    player.unlock();
    player.unlock();
    expect(FakeAudio.all).toHaveLength(1);
    const a = FakeAudio.last;
    expect(a.played).toHaveLength(1);
    expect(a.played[0]).toMatch(/^data:audio\/wav;base64,/);
    expect([a.preload, a.attributes.playsinline]).toEqual(['auto', '']);
    const wav = Buffer.from(a.played[0].split(',')[1], 'base64');
    expect([wav.toString('latin1', 0, 4), wav.toString('latin1', 8, 16), wav.readUInt32LE(4)]).toEqual(['RIFF', 'WAVEfmt ', wav.length - 8]);
    expect([wav.readUInt16LE(20), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt32LE(40)]).toEqual([1, 1, 8000, wav.length - 44]);
    expect(new Set(wav.subarray(44))).toEqual(new Set([0x80])); // silent
  });

  it('tries again in the next tap when it was refused (the call did not come from a tap)', async () => {
    FakeAudio.mode = 'blocked';
    player.unlock();
    await tick();
    FakeAudio.mode = 'play';
    player.unlock();
    expect(FakeAudio.last.played).toHaveLength(1);
    expect(FakeAudio.all).toHaveLength(1);
  });

  it('gives way to a clip started right after it, and leaves a playing clip alone', async () => {
    player.unlock();
    const p = player.play(clip);
    expect(FakeAudio.last.played.map((s) => s.slice(0, 5))).toEqual(['data:', 'blob:']);
    expect(await now(p)).toBe('pending');
    player.unlock();
    expect(FakeAudio.last.src).toBe('blob:1');
  });

  it('does nothing without <audio> support', async () => {
    vi.stubGlobal('Audio', undefined);
    expect(() => player.unlock()).not.toThrow();
    expect(await player.play(clip)).toBe('failed');
    expect(() => player.stop()).not.toThrow();
  });
});

describe('play', () => {
  it('plays at the given speed without changing the pitch, and settles when the clip has ended', async () => {
    const p = player.play(clip, 0.75);
    const a = FakeAudio.last;
    expect(a.played).toEqual(['blob:1']);
    expect([a.playbackRate, a.defaultPlaybackRate, a.preservesPitch]).toEqual([0.75, 0.75, true]);
    expect(player.playing()).toBe(true);
    await run(a, 2000);
    expect(await now(p)).toBe('pending');
    expect(revoked).toEqual([]);
    a.finish();
    expect(await now(p)).toBe('ended');
    expect(player.playing()).toBe(false);
    expect(revoked).toEqual(['blob:1']);
  });

  it('reuses the same element for every clip', async () => {
    for (let i = 0; i < 3; i++) {
      const p = player.play(clip);
      FakeAudio.last.finish();
      expect(await now(p)).toBe('ended');
    }
    expect(FakeAudio.all).toHaveLength(1);
    expect(revoked).toEqual(['blob:1', 'blob:2', 'blob:3']);
  });

  it('a newer clip takes over: the first settles, its late events do not touch the second', async () => {
    const first = player.play(clip);
    const second = player.play(clip);
    const a = FakeAudio.last;
    expect(await now(first)).toBe('paused');
    a.dispatchEvent(new Event('pause')); // still on its way from the first clip
    a.dispatchEvent(new Event('ended'));
    expect(await now(second)).toBe('pending');
    expect(a.src).toBe('blob:2');
    a.finish();
    expect(await now(second)).toBe('ended');
  });

  it('stop() settles it at once and pauses', async () => {
    const p = player.play(clip);
    player.stop();
    expect(FakeAudio.last.paused).toBe(true);
    expect(await now(p)).toBe('paused');
    expect(revoked).toEqual(['blob:1']);
  });

  it('a call or the lock screen pauses it: that is the end, not a failure', async () => {
    const p = player.play(clip);
    await run(FakeAudio.last, 500);
    FakeAudio.last.interrupt();
    expect(await now(p)).toBe('paused');
  });

  it('fails when the clip cannot be decoded', async () => {
    const p = player.play(clip);
    FakeAudio.last.fail();
    expect(await now(p)).toBe('failed');
    expect(FakeAudio.last.paused).toBe(true);
  });

  it('fails when iOS wants a tap first, and the next tap unlocks', async () => {
    player.unlock();
    FakeAudio.mode = 'blocked';
    expect(await now(player.play(clip))).toBe('failed');
    FakeAudio.mode = 'play';
    player.unlock();
    expect(FakeAudio.last.src).toMatch(/^data:/);
  });

  it('fails instead of throwing when the clip cannot be handed over', async () => {
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      throw new Error('no memory');
    });
    expect(await now(player.play(clip))).toBe('failed');
    expect(player.playing()).toBe(false);
  });
});

describe('the watchdog', () => {
  it('"ended" never comes: over once the position stands still', async () => {
    const p = player.play(clip);
    const a = FakeAudio.last;
    await run(a, 1000);
    await tick(1250);
    expect(await now(p)).toBe('pending');
    await tick(500);
    expect(await now(p)).toBe('ended');
    expect(a.paused).toBe(true);
  });

  it('a long clip is not cut off while it moves', async () => {
    const p = player.play(clip);
    await run(FakeAudio.last, 40_000);
    expect(await now(p)).toBe('pending');
  });

  it('never starts (after a call): failed, paused for good, and the next tap takes a new element', async () => {
    player.unlock();
    FakeAudio.mode = 'hang';
    const p = player.play(clip);
    const dead = FakeAudio.last;
    await tick(2750);
    expect(await now(p)).toBe('pending');
    await tick(500);
    expect(await now(p)).toBe('failed');
    expect(dead.paused).toBe(true);
    FakeAudio.mode = 'play';
    player.unlock();
    expect(FakeAudio.all).toHaveLength(2);
    const q = player.play(clip);
    expect(FakeAudio.last).not.toBe(dead);
    FakeAudio.last.finish();
    expect(await now(q)).toBe('ended');
  });

  it('leaves nothing running after the clip', async () => {
    const p = player.play(clip);
    FakeAudio.last.finish();
    await now(p);
    expect(vi.getTimerCount()).toBe(0);
  });
});
