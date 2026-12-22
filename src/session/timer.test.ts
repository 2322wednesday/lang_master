import { describe, expect, it } from 'vitest';
import { PausableClock, responseTime } from './timer';

function fakeNow() {
  let t = 1000;
  return { now: () => t, tick: (ms: number) => (t += ms) };
}

describe('PausableClock', () => {
  it('excludes paused spans and needs every reason cleared to run again', () => {
    const f = fakeNow();
    const c = new PausableClock(f.now);
    f.tick(500);
    c.pause('hidden');
    f.tick(10_000);
    c.pause('audio');
    c.resume('hidden');
    f.tick(2000); // still paused for audio
    expect(c.elapsed()).toBe(500);
    c.resume('audio');
    f.tick(300);
    expect(c.elapsed()).toBe(800);
  });

  it('can start paused', () => {
    const f = fakeNow();
    const c = new PausableClock(f.now, ['hidden']);
    f.tick(4000);
    expect(c.elapsed()).toBe(0);
    c.resume('hidden');
    f.tick(100);
    expect(c.elapsed()).toBe(100);
  });
});

describe('responseTime', () => {
  it('is null while the prompt audio plays or after a minute', () => {
    const f = fakeNow();
    const c = new PausableClock(f.now);
    f.tick(2500);
    expect(responseTime(c)).toBe(2500);
    c.pause('audio');
    expect(responseTime(c)).toBeNull();
    c.resume('audio');
    f.tick(70_000);
    expect(responseTime(c)).toBeNull();
  });
});
