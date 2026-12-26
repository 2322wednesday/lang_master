// The saved state when iOS takes the storage away: what IndexedDB did not take goes to localStorage and is there at the
// next start, and a start that could not read the record never replaces it. Run through the store, as the app does.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const LOST = 'Connection to Indexed Database server lost. Refresh the page to try again';
const idb = vi.hoisted(() => ({
  map: new Map<string, unknown>(),
  /** so many of the next calls fail */
  refuse: 0,
  /** calls that wait for an answer; null = they are answered at once */
  held: null as null | { done: () => void; fail: () => void }[],
}));
vi.mock('idb-keyval', () => {
  const op = async (run: () => unknown) => {
    if (idb.held) await new Promise<void>((done, no) => idb.held!.push({ done, fail: () => no(new DOMException(LOST, 'UnknownError')) }));
    if (idb.refuse > 0 && idb.refuse--) throw new DOMException(LOST, 'UnknownError');
    return run();
  };
  return {
    get: (k: string) => op(() => structuredClone(idb.map.get(k))),
    set: (k: string, v: unknown) => op(() => void idb.map.set(k, structuredClone(v))),
    del: (k: string) => op(() => void idb.map.delete(k)),
  };
});

const KEY = 'lang-master:state:v1';

/** Closes the app and opens it again. */
async function open() {
  vi.resetModules();
  const { useStore, persistNow } = await import('../state/store');
  await useStore.getState().hydrate();
  const app = useStore.getState;
  return {
    app,
    xp: () => app().stats.totalXp,
    save: persistNow,
    /** a session of 20 XP; both languages on one day give 15 more */
    study(lang: 'ja' | 'en') {
      app().recordSession({ lang, xp: 20, seconds: 60, act: `lesson:${lang}`, qualifies: true });
      return persistNow();
    },
  };
}

beforeEach(() => {
  idb.map.clear();
  idb.refuse = 0;
  idb.held = null;
  localStorage.clear();
});

describe('the saved state', () => {
  it.each([1, 2, Infinity])('keeps what was studied while IndexedDB refused %d save(s)', async (refuse) => {
    let run = await open();
    run.app().setSettings({ onboarded: true });
    await run.save();
    run = await open();
    idb.refuse = refuse;
    await run.study('ja');
    await run.study('en');
    idb.refuse = 0;
    for (let i = 0; i < 3; i++) {
      run = await open();
      expect(run.xp()).toBe(55);
      expect(run.app().stats.streak.current).toBe(1);
      await run.save();
    }
    expect(localStorage.length).toBe(0); // IndexedDB has it all again
  });

  it('is not replaced after a start that could not read it', async () => {
    let run = await open();
    await run.study('ja');
    idb.refuse = 1; // only this one read
    run = await open();
    expect(run.xp()).toBe(0);
    run.app().setSettings({ onboarded: true });
    await run.save();
    await run.study('en');
    run = await open();
    expect(run.xp()).toBe(20);
  });

  it('goes on from the copy when a later start cannot read IndexedDB either', async () => {
    let run = await open();
    await run.save();
    idb.refuse = Infinity;
    await run.study('ja');
    run = await open();
    expect(run.xp()).toBe(20);
    await run.study('en');
    idb.refuse = 0;
    run = await open();
    expect(run.xp()).toBe(55);
  });

  it('takes the later save, wherever it went', async () => {
    let run = await open();
    await run.study('ja');
    idb.refuse = 1;
    run.app().setSettings({ theme: 'dark' }); // only in the copy …
    await run.save();
    expect(localStorage.getItem(KEY)).toContain('"dark"');
    await run.study('en'); // … and then all of it in IndexedDB
    expect(localStorage.length).toBe(0);
    run = await open();
    expect(run.xp()).toBe(55);
    expect(run.app().settings.theme).toBe('dark');
    expect(run.app().snapshot()).not.toHaveProperty('rev'); // the number is no part of a backup
  });

  it('does not go back to a copy from before the saves were numbered', async () => {
    let run = await open();
    await run.study('ja');
    localStorage.setItem(KEY, JSON.stringify({ schemaVersion: 2, settings: {}, cards: {} }));
    run = await open();
    expect(run.xp()).toBe(20);
  });

  it('reads the record of an older version, and a copy without a record', async () => {
    let run = await open();
    await run.study('ja');
    const old = { ...(idb.map.get(KEY) as object), rev: undefined };
    idb.map.set(KEY, old);
    run = await open();
    expect(run.xp()).toBe(20);
    idb.map.clear();
    localStorage.setItem(KEY, JSON.stringify(old));
    run = await open();
    expect(run.xp()).toBe(20);
  });

  it.each([
    ['both fail, the newer one first', [1, 0], 'fail', 'fail'],
    ['both fail in their order', [0, 1], 'fail', 'fail'],
    ['only the older one arrives', [0, 1], 'done', 'fail'],
    ['only the newer one arrives', [0, 1], 'fail', 'done'],
  ] as const)('keeps the newer of two saves that are on their way together: %s', async (_name, order, older, newer) => {
    let run = await open();
    await run.save();
    idb.held = [];
    const saves = [run.study('ja'), run.study('en')];
    await vi.waitFor(() => expect(idb.held).toHaveLength(2));
    const waiting = idb.held;
    idb.held = null;
    for (const i of order) {
      waiting[i][[older, newer][i]]();
      await new Promise((r) => setTimeout(r));
    }
    await Promise.all(saves);
    run = await open();
    expect(run.xp()).toBe(55);
  });

  it('is gone after 모든 기록 지우기, the copy as well', async () => {
    let run = await open();
    await run.save();
    idb.refuse = 1;
    await run.study('ja');
    expect(localStorage.length).toBe(1);
    await run.app().resetAll();
    expect(localStorage.length).toBe(0);
    await run.save();
    run = await open();
    expect(run.xp()).toBe(0);
  });
});
