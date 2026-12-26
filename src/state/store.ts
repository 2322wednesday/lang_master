// Global app state (zustand) persisted to IndexedDB. Actions never mutate; they copy touched slices.
import { create } from 'zustand';
import type { Lang } from '../types/content';
import type {
  CardState,
  ContentRequest,
  DayKey,
  MistakeEntry,
  PersistedState,
  PracticePack,
  Settings,
  Stats,
} from '../types/state';
import { createSaver, loadState, requestPersistence, clearState } from '../lib/storage';
import {
  applyRepair,
  emptyStats,
  normDay,
  repairOpen,
  repairProgress,
  touchStreak,
  XP,
  type StreakEvent,
} from '../lib/gamify';
import { dayKey } from '../lib/dates';
import { uid } from '../lib/id';
import { sanitizeSkinSettings } from '../lib/season';
import { clampPetName, markGrowthSeen, newPet, sanitizePet, type PetStage, type PetState } from '../pet/pet';

export const SCHEMA_VERSION = 2;
const MAX_MISTAKES = 400;

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  goalTier: 'steady',
  langOrder: ['ja', 'en'],
  koPronMode: 'auto',
  furigana: true,
  voiceMode: 'natural',
  clipRate: { en: 1, ja: 1 },
  audioOffline: false,
  audioCardSeen: false,
  ttsRate: { en: 1, ja: 0.9 },
  voiceURI: {},
  sound: true,
  autoplayAudio: true,
  speaking: true,
  speechAutoScore: false,
  firstReviewNextDay: { en: true, ja: true },
  claude: { route: 'universal', maxUrlLen: 8000 },
  backupRemindDays: 7,
  theme: 'system',
};

export function initialState(): PersistedState {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: structuredClone(DEFAULT_SETTINGS),
    progress: { lessons: {}, unitReviews: {}, kana: {}, checkpoints: {}, deck: {}, triaged: {}, lastUnit: {} },
    cards: {},
    stats: emptyStats(),
    mistakes: [],
    requests: [],
    bookmarks: { items: {} },
    practice: {},
    itemNotes: {},
    // no record = the egg, not named yet. The key is listed (undefined) on purpose: zustand's set() merges,
    // so `set({ ...initialState() })` (resetAll, tests) must overwrite an old cat instead of keeping it.
    pet: undefined,
  };
}

/** Fill in fields added in later versions so old states and backups keep loading. */
export function migrate(raw: Partial<PersistedState> | null | undefined): PersistedState {
  const base = initialState();
  if (!raw || typeof raw !== 'object') return base;
  const rs = (raw.settings ?? {}) as Partial<Settings>;
  const days: Stats['days'] = {};
  for (const [k, d] of Object.entries(raw.stats?.days ?? {})) days[k] = normDay(d);
  // v1 cards had a different packing: drop them (no real users before v2)
  const cards: Record<string, CardState> = {};
  for (const [id, c] of Object.entries(raw.cards ?? {})) if ((c as CardState).m === 7) cards[id] = c as CardState;
  return {
    ...base,
    ...raw,
    schemaVersion: SCHEMA_VERSION,
    settings: {
      ...base.settings,
      ...rs,
      voiceMode: rs.voiceMode === 'device' ? 'device' : 'natural',
      clipRate: { ...base.settings.clipRate, ...(rs.clipRate ?? {}) },
      audioOffline: rs.audioOffline === true,
      audioCardSeen: rs.audioCardSeen === true,
      ttsRate: { ...base.settings.ttsRate, ...(rs.ttsRate ?? {}) },
      voiceURI: { ...(rs.voiceURI ?? {}) },
      firstReviewNextDay: { ...base.settings.firstReviewNextDay, ...(rs.firstReviewNextDay ?? {}) },
      claude: { ...base.settings.claude, ...(rs.claude ?? {}) },
      ...sanitizeSkinSettings(rs),
    },
    progress: { ...base.progress, ...(raw.progress ?? {}) },
    cards,
    stats: {
      ...base.stats,
      ...(raw.stats ?? {}),
      days,
      streak: { ...base.stats.streak, ...(raw.stats?.streak ?? {}) },
      achievements: { ...(raw.stats?.achievements ?? {}) },
      counters: { ...(raw.stats?.counters ?? {}) },
    },
    mistakes: raw.mistakes ?? [],
    requests: (raw.requests ?? []).map((r) => ({ ...r, kind: r.kind ?? 'request' })),
    bookmarks: { items: { ...(raw.bookmarks?.items ?? {}) } },
    practice: { ...(raw.practice ?? {}) },
    itemNotes: { ...(raw.itemNotes ?? {}) },
    // pet.ts sanitizePet: absent → undefined (the egg, not named yet); a seenStage from the six-stage draft → 3
    pet: sanitizePet((raw as { pet?: unknown }).pet),
  };
}

export interface SessionRecord {
  lang: Lang;
  /** XP earned by the session (before the both-languages bonus) */
  xp: number;
  seconds: number;
  newItems?: number;
  /** of which vocabulary-deck words */
  deckNew?: number;
  /** of which kana characters */
  kanaNew?: number;
  reviews?: number;
  /** activity tag for the Today checklist: "lesson:ja", "review:en", "practice:en" … */
  act: string;
  /** counts for the streak and the both-languages bonus */
  qualifies: boolean;
  /** a completed review round (repair mission) */
  round?: boolean;
  /** study day to credit (defaults to the current one) */
  day?: DayKey;
}

export interface RecordResult {
  events: StreakEvent[];
  /** both-languages bonus granted now */
  bonus: number;
}

const QUAL = /^(lesson|story|kana|deck|unitReview|review|checkpoint|mistakes|listening|speaking|practice|reteach):(en|ja)$/;

export interface AppStore extends PersistedState {
  hydrated: boolean;
  hydrate(): Promise<void>;
  setSettings(patch: Partial<Settings>): void;
  /** create or replace the pet record — undefined removes it (the egg shows again) */
  setPet(pet: PetState | undefined): void;
  /** name (or rename) the pet; creates the record when there is none yet */
  namePet(name: string): void;
  /** the hatch / evolution celebration for `stage` was shown (creates the record with the default name if needed) */
  markPetSeen(stage: PetStage): void;
  upsertCards(patch: Record<string, CardState>): void;
  removeCards(ids: string[]): void;
  /** XP, time, streak, both-languages bonus and repair for a finished session. */
  recordSession(r: SessionRecord): RecordResult;
  /** "Claude와 연습했어요" check-in: +10 XP for the first two a day. */
  recordAiDone(lang: Lang): number;
  setDayClear(day: DayKey, clear: boolean): void;
  completeLesson(lessonId: string, unitId: string, lang: Lang): void;
  completeKana(lessonId: string): void;
  completeUnitReview(unitId: string): void;
  recordCheckpoint(id: string, score: number, passed: boolean): void;
  markDeckIntroduced(setId: string, count: number): void;
  markTriaged(setId: string): void;
  setLastUnit(lang: Lang, unitId: string): void;
  addMistakes(entries: MistakeEntry[]): void;
  clearMistakes(keys: string[]): void;
  addRequest(kind: ContentRequest['kind'], text: string, context?: string): void;
  updateRequest(id: string, patch: Partial<ContentRequest>): void;
  removeRequest(id: string): void;
  toggleBookmark(itemId: string): void;
  unlockAchievements(ids: string[]): void;
  bumpCounters(patch: Record<string, number>): void;
  addPracticePack(pack: PracticePack): void;
  removePracticePack(unitId: string, addedAt: number): void;
  setItemNote(itemId: string, text: string): void;
  markBackup(): void;
  markWeeklySeen(monday: DayKey): void;
  importState(raw: unknown): void;
  resetAll(): Promise<void>;
  snapshot(): PersistedState;
}

const saver = createSaver();
/** the one hydrate() run of this page (see hydrate) */
let hydrating: Promise<void> | null = null;

function pick(s: AppStore): PersistedState {
  return {
    schemaVersion: s.schemaVersion,
    settings: s.settings,
    progress: s.progress,
    cards: s.cards,
    stats: s.stats,
    mistakes: s.mistakes,
    requests: s.requests,
    bookmarks: s.bookmarks,
    practice: s.practice,
    itemNotes: s.itemNotes,
    pet: s.pet,
  };
}

export const useStore = create<AppStore>()((set, get) => ({
  ...initialState(),
  hydrated: false,

  hydrate() {
    // once per page load: React StrictMode runs the mount effect twice in development, and a second load
    // landing after the first one's follow-up changes (e.g. App's season skin patch) would overwrite them
    hydrating ??= (async () => {
      const loaded = await loadState();
      set({ ...migrate(loaded), hydrated: true });
      void requestPersistence();
    })();
    return hydrating;
  },

  setSettings(patch) {
    set((s) => ({ settings: { ...s.settings, ...patch } }));
  },

  setPet(pet) {
    set({ pet });
  },

  namePet(name) {
    set((s) => ({ pet: s.pet ? { ...s.pet, name: clampPetName(name) } : newPet(name) }));
  },

  markPetSeen(stage) {
    set((s) => {
      const next = markGrowthSeen(s.pet ?? newPet(), stage);
      return next === s.pet ? {} : { pet: next };
    });
  },

  upsertCards(patch) {
    set((s) => ({ cards: { ...s.cards, ...patch } }));
  },

  removeCards(ids) {
    set((s) => {
      const cards = { ...s.cards };
      for (const id of ids) delete cards[id];
      return { cards };
    });
  },

  recordSession({ lang, xp, seconds, newItems = 0, deckNew = 0, kanaNew = 0, reviews = 0, act, qualifies, round, day }) {
    const today = day ?? dayKey();
    const s = get();
    const days = { ...s.stats.days };
    const d = normDay(days[today]);
    d.xp = { ...d.xp, [lang]: d.xp[lang] + xp };
    d.sessions += 1;
    d.seconds = { ...d.seconds, [lang]: d.seconds[lang] + Math.max(0, Math.round(seconds)) };
    d.newItems = { ...d.newItems, [lang]: d.newItems[lang] + newItems };
    if (deckNew) d.deckNew = (d.deckNew ?? 0) + deckNew;
    if (kanaNew) d.kanaNew = (d.kanaNew ?? 0) + kanaNew;
    d.reviews = { ...d.reviews, [lang]: d.reviews[lang] + reviews };
    if (!d.done.includes(act)) d.done = [...d.done, act];
    if (round) d.rounds += 1;
    let streak = s.stats.streak;
    let events: StreakEvent[] = [];
    if (qualifies && !d.qualified) {
      d.qualified = true;
      days[today] = d;
      ({ streak, events } = touchStreak(streak, days, today));
    }
    let bonus = 0;
    const hasQ = (l: Lang) => d.done.some((t) => QUAL.test(t) && t.endsWith(`:${l}`));
    if (qualifies && !d.bonus && hasQ('en') && hasQ('ja')) {
      d.bonus = true;
      bonus = XP.bothLangs;
      d.xp = { ...d.xp, [lang]: d.xp[lang] + bonus };
    }
    if (repairOpen(streak, today) && repairProgress(d).done) {
      const r = applyRepair(streak, today, days);
      streak = r.streak;
      events = [...events, ...r.events];
    }
    days[today] = d;
    set({ stats: { ...s.stats, totalXp: s.stats.totalXp + xp + bonus, days, streak } });
    return { events, bonus };
  },

  recordAiDone(lang) {
    const today = dayKey();
    const s = get();
    const d = normDay(s.stats.days[today]);
    const xp = d.ai < XP.aiPerDay ? XP.ai : 0;
    d.ai += 1;
    d.xp = { ...d.xp, [lang]: d.xp[lang] + xp };
    set({
      stats: {
        ...s.stats,
        totalXp: s.stats.totalXp + xp,
        days: { ...s.stats.days, [today]: d },
        counters: { ...s.stats.counters, ai: (s.stats.counters.ai ?? 0) + 1 },
      },
    });
    return xp;
  },

  setDayClear(day, clear) {
    set((s) => {
      const d = normDay(s.stats.days[day]);
      if (d.clear === clear) return {};
      return { stats: { ...s.stats, days: { ...s.stats.days, [day]: { ...d, clear } } } };
    });
  },

  completeLesson(lessonId, unitId, lang) {
    set((s) => ({
      progress: {
        ...s.progress,
        lessons: { ...s.progress.lessons, [lessonId]: (s.progress.lessons[lessonId] ?? 0) + 1 },
        lastUnit: { ...s.progress.lastUnit, [lang]: unitId },
      },
    }));
  },

  completeKana(lessonId) {
    set((s) => ({
      progress: { ...s.progress, kana: { ...s.progress.kana, [lessonId]: (s.progress.kana[lessonId] ?? 0) + 1 } },
    }));
  },

  completeUnitReview(unitId) {
    set((s) => ({ progress: { ...s.progress, unitReviews: { ...s.progress.unitReviews, [unitId]: Date.now() } } }));
  },

  recordCheckpoint(id, score, passed) {
    set((s) => {
      const prev = s.progress.checkpoints[id];
      const next = {
        best: Math.max(prev?.best ?? 0, score),
        attempts: (prev?.attempts ?? 0) + 1,
        passedAt: prev?.passedAt ?? (passed ? Date.now() : undefined),
      };
      return { progress: { ...s.progress, checkpoints: { ...s.progress.checkpoints, [id]: next } } };
    });
  },

  markDeckIntroduced(setId, count) {
    set((s) => ({
      progress: { ...s.progress, deck: { ...s.progress.deck, [setId]: (s.progress.deck[setId] ?? 0) + count } },
    }));
  },

  markTriaged(setId) {
    set((s) => ({ progress: { ...s.progress, triaged: { ...s.progress.triaged, [setId]: Date.now() } } }));
  },

  setLastUnit(lang, unitId) {
    set((s) => ({ progress: { ...s.progress, lastUnit: { ...s.progress.lastUnit, [lang]: unitId } } }));
  },

  addMistakes(entries) {
    if (!entries.length) return;
    set((s) => ({ mistakes: [...s.mistakes, ...entries].slice(-MAX_MISTAKES) }));
  },

  clearMistakes(keys) {
    if (!keys.length) return;
    const k = new Set(keys);
    set((s) => ({ mistakes: s.mistakes.map((m) => (k.has(m.key) && !m.cleared ? { ...m, cleared: true } : m)) }));
  },

  addRequest(kind, text, context) {
    const r: ContentRequest = { id: uid('req-'), at: Date.now(), kind, text: text.trim(), context };
    if (!r.text) return;
    set((s) => ({ requests: [...s.requests, r] }));
  },

  updateRequest(id, patch) {
    set((s) => ({ requests: s.requests.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  },

  removeRequest(id) {
    set((s) => ({ requests: s.requests.filter((r) => r.id !== id) }));
  },

  toggleBookmark(itemId) {
    set((s) => {
      const items = { ...s.bookmarks.items };
      if (items[itemId]) delete items[itemId];
      else items[itemId] = Date.now();
      return { bookmarks: { items } };
    });
  },

  unlockAchievements(ids) {
    if (!ids.length) return;
    set((s) => {
      const a = { ...s.stats.achievements };
      for (const id of ids) a[id] ??= Date.now();
      return { stats: { ...s.stats, achievements: a } };
    });
  },

  bumpCounters(patch) {
    set((s) => {
      const counters = { ...s.stats.counters };
      for (const [k, v] of Object.entries(patch)) counters[k] = (counters[k] ?? 0) + v;
      return { stats: { ...s.stats, counters } };
    });
  },

  addPracticePack(pack) {
    set((s) => ({ practice: { ...s.practice, [pack.unitId]: [...(s.practice[pack.unitId] ?? []), pack] } }));
  },

  removePracticePack(unitId, addedAt) {
    set((s) => ({ practice: { ...s.practice, [unitId]: (s.practice[unitId] ?? []).filter((p) => p.addedAt !== addedAt) } }));
  },

  setItemNote(itemId, text) {
    set((s) => {
      const itemNotes = { ...s.itemNotes };
      if (text.trim()) itemNotes[itemId] = text.trim();
      else delete itemNotes[itemId];
      return { itemNotes };
    });
  },

  markBackup() {
    set((s) => ({ progress: { ...s.progress, lastBackupAt: Date.now() } }));
  },

  markWeeklySeen(monday) {
    set((s) => ({ progress: { ...s.progress, weeklySeen: monday } }));
  },

  importState(raw) {
    const wrapped = raw as { app?: string; state?: unknown };
    const data = (wrapped && wrapped.app === 'lang-master' && wrapped.state ? wrapped.state : raw) as Partial<PersistedState>;
    if (!data || typeof data !== 'object' || !('settings' in data) || !('cards' in data))
      throw new Error('Lang Master 백업 파일이 아니에요.');
    set({ ...migrate(data), hydrated: true });
  },

  async resetAll() {
    await clearState();
    // every persisted field, the pet included (initialState lists it as undefined): a fresh start gets a new egg
    set({ ...initialState(), hydrated: true });
  },

  snapshot() {
    return pick(get());
  },
}));

// Persist every change after hydration (debounced), and flush when the app is hidden.
useStore.subscribe((s, prev) => {
  if (!s.hydrated) return;
  if (
    s.settings !== prev.settings ||
    s.progress !== prev.progress ||
    s.cards !== prev.cards ||
    s.stats !== prev.stats ||
    s.mistakes !== prev.mistakes ||
    s.requests !== prev.requests ||
    s.bookmarks !== prev.bookmarks ||
    s.practice !== prev.practice ||
    s.itemNotes !== prev.itemNotes ||
    s.pet !== prev.pet
  ) {
    saver.schedule(pick(s));
  }
});

/** Write the current state now (after an answer or a finished session: iOS may kill the app). */
export function persistNow(): Promise<void> {
  const s = useStore.getState();
  if (s.hydrated) saver.schedule(pick(s));
  return saver.flush();
}

if (typeof window !== 'undefined') {
  const flush = () => void saver.flush();
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
}
