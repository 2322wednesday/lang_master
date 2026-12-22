// @vitest-environment jsdom
// Recording lifecycle: a cancelled take leaves no object URL behind and the microphone is always released.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startRecording } from './speech';

class FakeTrack {
  stopped = false;
  stop() {
    this.stopped = true;
  }
}

class FakeRecorder {
  static throwOnCreate = false;
  static last: FakeRecorder | null = null;
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/mp4';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() {
    if (FakeRecorder.throwOnCreate) throw new Error('NotSupportedError');
    FakeRecorder.last = this;
  }
  static isTypeSupported(t: string) {
    return t === 'audio/mp4';
  }
  start() {
    this.state = 'recording';
  }
  /** like the browser: data, then stop, asynchronously */
  stop() {
    this.state = 'inactive';
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(['voice'], { type: 'audio/mp4' }) });
      this.onstop?.();
    });
  }
}

let tracks: FakeTrack[];
const created: string[] = [];
const revoked: string[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  tracks = [new FakeTrack()];
  created.length = 0;
  revoked.length = 0;
  FakeRecorder.throwOnCreate = false;
  FakeRecorder.last = null;
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: () => Promise.resolve({ getTracks: () => tracks }) },
  });
  let n = 0;
  URL.createObjectURL = () => {
    const u = `blob:rec-${++n}`;
    created.push(u);
    return u;
  };
  URL.revokeObjectURL = (u: string) => {
    revoked.push(u);
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = () => new Promise<void>((r) => queueMicrotask(() => queueMicrotask(r)));

describe('startRecording', () => {
  it('stop() hands the take over with an object URL and releases the mic', async () => {
    const rec = await startRecording(15000);
    const res = await rec.stop();
    expect(res.url).toBe('blob:rec-1');
    expect(res.blob.size).toBeGreaterThan(0);
    expect(tracks.every((t) => t.stopped)).toBe(true);
    expect(revoked).toEqual([]); // the caller owns it now
  });

  it('cancel() makes no object URL and releases the mic', async () => {
    const rec = await startRecording(15000);
    rec.cancel();
    expect(tracks.every((t) => t.stopped)).toBe(true);
    await settle();
    expect(created).toEqual([]);
    await expect(rec.stop()).rejects.toThrow('cancelled');
  });

  it('cancel() after the max-length guard stopped the take revokes its URL', async () => {
    const rec = await startRecording(1000);
    vi.advanceTimersByTime(1000); // guard stops the recorder
    await settle();
    expect(created).toEqual(['blob:rec-1']);
    rec.cancel();
    expect(revoked).toEqual(['blob:rec-1']);
  });

  it('cancel() after stop() leaves the take to the caller', async () => {
    const rec = await startRecording(15000);
    const pending = rec.stop();
    rec.cancel();
    const res = await pending;
    expect(res.url).toBe('blob:rec-1');
    expect(revoked).toEqual([]);
  });

  it('releases the mic when the recorder cannot be created', async () => {
    FakeRecorder.throwOnCreate = true;
    await expect(startRecording(15000)).rejects.toThrow('NotSupportedError');
    expect(tracks.every((t) => t.stopped)).toBe(true);
  });
});
