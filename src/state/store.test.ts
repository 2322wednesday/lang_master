// The store's pet record and skin settings: naming, celebrations marked as seen, migrate() of old saves
// and backups, the persisted snapshot, and hydrate() loading only once per page.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistedState } from '../types/state';

const storage = vi.hoisted(() => ({
  loads: 0,
  saved: [] as unknown[],
  release: null as null | ((s: unknown) => void),
}));

vi.mock('../lib/storage', () => ({
  loadState: () => {
    storage.loads += 1;
    return new Promise((res) => {
      storage.release = res;
    });
  },
  clearState: async () => {},
  requestPersistence: async () => true,
  createSaver: () => ({
    schedule: (s: unknown) => storage.saved.push(s),
    flush: async () => {},
  }),
}));

import { initialState, migrate, useStore } from './store';

beforeEach(() => {
  useStore.setState({ ...initialState(), hydrated: false });
});

describe('pet actions', () => {
  it('namePet creates the record, then renames it (keeping when it was made)', () => {
    expect(useStore.getState().pet).toBeUndefined();
    useStore.getState().namePet('  나비  ');
    const made = useStore.getState().pet!;
    expect(made.name).toBe('나비');
    expect(typeof made.createdAt).toBe('number');
    expect(made.seenStage).toBeUndefined();

    useStore.getState().namePet('가나다라마바사아자차');
    expect(useStore.getState().pet).toEqual({ ...made, name: '가나다라마바사아' });
    useStore.getState().namePet('   ');
    expect(useStore.getState().pet!.name).toBe('치즈');
  });

  it('markPetSeen records hatch / evolutions, never goes back, and creates a 치즈 record if needed', () => {
    useStore.getState().markPetSeen(1);
    const hatched = useStore.getState().pet!;
    expect(hatched).toMatchObject({ name: '치즈', seenStage: 1 });
    expect(typeof hatched.hatchedAt).toBe('number');

    useStore.getState().markPetSeen(0);
    expect(useStore.getState().pet).toBe(hatched); // unchanged: no save, no re-render

    useStore.getState().markPetSeen(2);
    expect(useStore.getState().pet).toEqual({ ...hatched, seenStage: 2 });
  });

  it('setPet replaces or removes the record; the persisted snapshot carries it', () => {
    useStore.getState().setPet({ name: '치즈', createdAt: 1, seenStage: 3, hatchedAt: 2 });
    expect(useStore.getState().snapshot().pet).toEqual({ name: '치즈', createdAt: 1, seenStage: 3, hatchedAt: 2 });
    useStore.getState().setPet(undefined);
    expect(useStore.getState().pet).toBeUndefined();
    expect(useStore.getState().snapshot().pet).toBeUndefined();
  });
});

describe('resetAll (설정 › 모든 기록 지우기)', () => {
  it('starts the cat over too: no record (a new egg), nothing celebrated, nothing saved', async () => {
    useStore.setState({ hydrated: true });
    useStore.getState().namePet('호떡');
    useStore.getState().markPetSeen(2);
    useStore.getState().setSettings({ skin: 'christmas', skinAsked: '2025-26' });
    expect(useStore.getState().pet).toMatchObject({ name: '호떡', seenStage: 2 });

    await useStore.getState().resetAll();
    expect(useStore.getState().hydrated).toBe(true);
    expect(useStore.getState().pet).toBeUndefined();
    expect(useStore.getState().snapshot().pet).toBeUndefined();
    expect(useStore.getState().settings.skin).toBeUndefined();
    expect(useStore.getState().settings.skinAsked).toBeUndefined();
    // the save that follows the reset has no cat either (it would come back after a reload)
    expect((storage.saved.at(-1) as PersistedState).pet).toBeUndefined();
  });

  it('a fresh initialState() always clears the record (set() merges)', () => {
    useStore.getState().namePet('나비');
    useStore.setState({ ...initialState() });
    expect(useStore.getState().pet).toBeUndefined();
  });
});

describe('migrate', () => {
  const load = (extra: Record<string, unknown>) => migrate(extra as Partial<PersistedState>);

  it('keeps no pet as no pet (the egg) and cleans a broken record', () => {
    expect(load({}).pet).toBeUndefined();
    expect(load({ pet: 'nope' }).pet).toBeUndefined();
    expect(load({ pet: [1] }).pet).toBeUndefined();
    expect(load({ pet: { name: '치즈냥냥', createdAt: 5, hatchedAt: 6, seenStage: 2 } }).pet).toEqual({
      name: '치즈냥냥',
      createdAt: 5,
      hatchedAt: 6,
      seenStage: 2,
    });
    // an earlier six-stage draft and an over-long name
    const old = load({ pet: { name: '가나다라마바사아자차카', createdAt: 5, seenStage: 5 } }).pet!;
    expect(old).toEqual({ name: '가나다라마바사아', createdAt: 5, seenStage: 3 });
    expect(load({ pet: { name: 42 } }).pet).toMatchObject({ name: '치즈' });
  });

  it('keeps a chosen skin and the season-end answer, drops anything else (absent = automatic)', () => {
    const ok = load({ settings: { skin: 'christmas', skinAsked: '2026-27' } }).settings;
    expect(ok.skin).toBe('christmas');
    expect(ok.skinAsked).toBe('2026-27');
    const bad = load({ settings: { skin: 'neon', skinAsked: 3 } }).settings;
    expect(bad.skin).toBeUndefined();
    expect(bad.skinAsked).toBeUndefined();
    expect(load({}).settings.skin).toBeUndefined();
  });

  it('gives saves from before the recorded voices the new defaults and leaves the device voice as it was set', () => {
    const old = load({ settings: { onboarded: true, ttsRate: { en: 0.8 }, voiceURI: { ja: 'kyoko' } } }).settings;
    expect(old).toMatchObject({ voiceMode: 'natural', clipRate: { en: 1, ja: 1 }, audioOffline: false, audioCardSeen: false });
    expect(old).toMatchObject({ onboarded: true, ttsRate: { en: 0.8, ja: 0.9 }, voiceURI: { ja: 'kyoko' } });
    expect(load({}).settings).toEqual(initialState().settings);
  });

  it('keeps the voice settings of a save, and ignores values it does not know', () => {
    const set = { voiceMode: 'device', audioOffline: true, audioCardSeen: true };
    expect(load({ settings: { ...set, clipRate: { ja: 0.85 } } }).settings).toMatchObject({ ...set, clipRate: { en: 1, ja: 0.85 } });
    const bad = load({ settings: { voiceMode: 'robot', audioOffline: 'yes', audioCardSeen: 1, clipRate: null } }).settings;
    expect(bad).toMatchObject({ voiceMode: 'natural', audioOffline: false, audioCardSeen: false, clipRate: { en: 1, ja: 1 } });
    // what is saved now loads the same way
    const s = initialState();
    s.settings.voiceMode = 'device';
    s.settings.clipRate.en = 1.1;
    expect(load(JSON.parse(JSON.stringify(s))).settings).toEqual(s.settings);
  });
});

describe('hydrate', () => {
  it('loads once per page even when called twice (StrictMode), so later patches are not overwritten', async () => {
    const a = useStore.getState().hydrate();
    const b = useStore.getState().hydrate();
    expect(storage.loads).toBe(1);
    storage.release!({ ...initialState(), pet: { name: '나비', createdAt: 1 } });
    await Promise.all([a, b]);
    expect(useStore.getState().hydrated).toBe(true);
    expect(useStore.getState().pet).toEqual({ name: '나비', createdAt: 1 });

    // e.g. App's season patch right after loading: a late second load must not undo it
    useStore.getState().setSettings({ skin: 'christmas' });
    await useStore.getState().hydrate();
    expect(storage.loads).toBe(1);
    expect(useStore.getState().settings.skin).toBe('christmas');
    expect(storage.saved.length).toBeGreaterThan(0);
  });
});
