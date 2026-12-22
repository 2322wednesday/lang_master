// Spaced repetition: FSRS-7 through ts-fsrs 6.0.1 (static definition, no lazily loaded model chunk).
// This is the ONLY module that imports ts-fsrs. Rules (docs/research/srs-gamification.md §1-3):
//  - an item enters SRS when its introducing lesson is finished; the lesson performance is its first
//    rating, scheduled with a 1-day cap so the first review is the next study day;
//  - one FSRS-logged review per item per study day (learning/relearning steps excepted);
//  - wrong → Again; hint / near-miss / slow → Hard; correct → Good; Easy only from "이미 알아요";
//  - a success in a format easier than the card's stage is practice only (not logged);
//  - leech at every 5th lapse → scheduleStatus "suspended" → 약점 카드 re-teach → forget().
import { dateChrono, defineScheduler, Rating } from 'ts-fsrs';
import {
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerLeechMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerStatsMiddleware,
} from 'ts-fsrs/middlewares';
import { FSRS7Model, FSRS7_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-7';
import type { ItemKind, Lang } from '../types/content';
import type { CardKind, CardState } from '../types/state';
import { dayKey, nextRollover } from './dates';

export const SRS_MODEL = 7 as const;
export const WEIGHTS_ID = 'ts-fsrs@6.0.1/fsrs7-default';
export const LEECH_THRESHOLD = 5;

const definition = defineScheduler({ model: FSRS7Model, chrono: dateChrono }).use(
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerStatsMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerLeechMiddleware, // before learning steps so 'suspended' is applied last
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
);

const base = {
  weights: FSRS7_DEFAULT_WEIGHTS,
  fractionalDays: true,
  desiredRetention: 0.9,
  enableFuzz: true,
  maximumInterval: 365,
  enableShortTerm: true,
  learningSteps: ['10m'] as const,
  relearningSteps: ['10m'] as const,
  graduatingInterval: 1,
  allowModelOverride: true,
  leechThreshold: LEECH_THRESHOLD,
  clearStatsOnForget: false,
};

const scheduler = definition.create({ config: base });
/** Only for the lesson-end rating of a newly taught item: first review = next study day. */
const firstScheduler = definition.create({ config: { ...base, maximumInterval: 1 } });

type FsrsCard = ReturnType<typeof scheduler.newCard>;

/** 1 Again, 2 Hard, 3 Good, 4 Easy. */
export type Grade = 1 | 2 | 3 | 4;
const RATING = { 1: Rating.Again, 2: Rating.Hard, 3: Rating.Good, 4: Rating.Easy } as const;
const SS = ['new', 'learning', 'review', 'suspended'] as const;

/** Exercise format family (stage ladder). */
export type Format = 'recog' | 'guided' | 'recall' | 'speak';
const RANK: Record<Format, number> = { recog: 0, guided: 1, recall: 2, speak: 2 };

const r4 = (x: number) => Math.round(x * 10000) / 10000;

function unpack(id: string, c: CardState): FsrsCard {
  return {
    cardId: id,
    stability: c.s,
    stabilityFast: c.sf,
    difficulty: c.d,
    state: c.st,
    scheduleStatus: SS[c.ss],
    dueAt: new Date(c.due),
    lastReviewAt: c.lr ? new Date(c.lr) : null,
    reps: c.r,
    lapses: c.l,
    scheduledDays: c.sd,
    learningStep: c.ls,
  } as unknown as FsrsCard;
}

function pack(f: FsrsCard, prev: Pick<CardState, 'lang' | 'k' | 'intro'> & Partial<CardState>): CardState {
  const x = f as unknown as {
    stability: number;
    stabilityFast: number;
    difficulty: number;
    state: number;
    scheduleStatus: string;
    dueAt: Date;
    lastReviewAt: Date | null;
    reps: number;
    lapses: number;
    scheduledDays: number;
    learningStep?: number;
  };
  const ss = Math.max(0, SS.indexOf(x.scheduleStatus as (typeof SS)[number])) as CardState['ss'];
  return {
    ...prev,
    m: SRS_MODEL,
    s: r4(x.stability),
    sf: r4(x.stabilityFast),
    d: r4(x.difficulty),
    st: x.state as CardState['st'],
    ss,
    due: +new Date(x.dueAt),
    lr: x.lastReviewAt ? +new Date(x.lastReviewAt) : 0,
    sd: r4(x.scheduledDays),
    ls: x.learningStep ?? 0,
    r: x.reps,
    l: x.lapses,
  } as CardState;
}

/** Card kind from the item id / item kind. */
export function cardKind(id: string, kind?: ItemKind): CardKind {
  if (id.startsWith('kana-')) return 'kana';
  if (/^en-[dt]\d{2}-/.test(id)) return 'deck';
  if (kind === 'kanji') return 'kanji';
  if (kind === 'expression') return 'expr';
  return 'word';
}

export function langOfId(id: string): Lang {
  return id.startsWith('en-') ? 'en' : 'ja';
}

/** Never let the clock go backwards past the last review (ts-fsrs throws). */
function clamp(now: number, c?: CardState): Date {
  return new Date(Math.max(now, (c?.lr ?? 0) + 1000));
}

export interface Logged {
  card: CardState;
  /** revlog row (see lib/revlog.ts) */
  grade: Grade;
  at: number;
}

/**
 * Creates the card of a newly taught item with its lesson-end rating.
 * nextDay = the first-review cap (per-language setting, default on).
 */
export function learn(id: string, kind: CardKind, grade: Grade, now = Date.now(), nextDay = true): Logged {
  const t = new Date(now);
  const sch = nextDay && grade !== 4 ? firstScheduler : scheduler;
  const fresh = sch.newCard({ cardId: id, now: t });
  const res = sch.review({ card: fresh, grade: RATING[grade], now: t });
  const card = pack(res.card as FsrsCard, { lang: langOfId(id), k: kind, intro: now });
  card.lastDay = dayKey(now);
  if (grade === 1) card.wrongAt = now;
  return { card, grade, at: now };
}

/** One FSRS review. Callers must respect canLog(). */
export function logReview(id: string, card: CardState, grade: Grade, now = Date.now()): Logged {
  const t = clamp(now, card);
  const res = scheduler.review({ card: unpack(id, card), grade: RATING[grade], now: t });
  const next = pack(res.card as FsrsCard, card);
  next.lastDay = dayKey(+t);
  if (grade === 1) next.wrongAt = +t;
  return { card: next, grade, at: +t };
}

/** Leech re-teach: reset memory state but keep lapse history, then rate like a lesson. */
export function relearn(id: string, card: CardState, grade: Grade, now = Date.now()): Logged {
  const t = clamp(now, card);
  const forgotten = scheduler.forget({ card: unpack(id, card), now: t }) as unknown as FsrsCard & { card?: FsrsCard };
  const reset = (forgotten.card ?? forgotten) as FsrsCard;
  const res = firstScheduler.review({ card: reset, grade: RATING[grade], now: t });
  const next = pack(res.card as FsrsCard, card);
  next.lastDay = dayKey(+t);
  if (grade === 1) next.wrongAt = +t;
  return { card: next, grade, at: +t };
}

/** One logged review per item per study day; learning/relearning cards again once their step is due. */
export function canLog(c: CardState, now = Date.now()): boolean {
  if (c.lastDay !== dayKey(now)) return true;
  return (c.st === 1 || c.st === 3) && c.due <= now;
}

export function isSuspended(c: CardState): boolean {
  return c.ss === 3;
}

/** Due for review now (review cards: any time on their due study day; steps: by the minute). */
export function isDue(c: CardState, now = Date.now()): boolean {
  if (c.hidden || c.ss === 3 || c.st === 0) return false;
  if (c.st === 1 || c.st === 3) return c.due <= now;
  return c.due < nextRollover(now) && c.lastDay !== dayKey(now);
}

/** Probability of recall now (FSRS-7 forgetting curve). */
export function retrievability(id: string, c: CardState, now = Date.now()): number {
  if (!c.lr) return 0;
  const elapsed = Math.max(0, (now - c.lr) / 86_400_000);
  const model = scheduler.model as unknown as { forgettingCurve: (card: FsrsCard, elapsedDays: number) => number };
  try {
    return model.forgettingCurve(unpack(id, c), elapsed);
  } catch {
    return Math.pow(1 + elapsed / (9 * Math.max(0.1, c.s)), -1);
  }
}

/** Stage ladder from slow stability: recognition → guided recall → free recall. */
export function stageFormat(c: CardState): Format {
  if (c.st === 1 || c.st === 3 || c.s < 4) return 'recog';
  return c.s < 21 ? 'guided' : 'recall';
}

export interface Signal {
  format: Format;
  /** first attempt correct */
  correct: boolean;
  gaveUp?: boolean;
  /** penalised hint (first letter, 한글 발음 reveal outside showKoPron units ...) */
  hint?: boolean;
  /** tolerated typo / inflection slip */
  nearMiss?: boolean;
  /** match exercise: mismatched at least once (caps at Hard, never Again) */
  hardCap?: boolean;
  rtMs?: number | null;
  slowMs?: number;
  /** speaking self-check: 1 못 말함, 2 머뭇거림, 3 정확히 */
  selfGrade?: 1 | 2 | 3;
}

/** Rating for the day's first encounter of an existing card; null = practice only (not logged). */
export function toRating(sig: Signal, c: CardState): Grade | null {
  if (sig.selfGrade) return sig.selfGrade;
  if (sig.hardCap) return 2;
  if (sig.gaveUp || !sig.correct) return 1;
  if (RANK[sig.format] < RANK[stageFormat(c)] && c.k !== 'kana' && c.k !== 'kanji') return null;
  if (sig.hint || sig.nearMiss) return 2;
  if (sig.rtMs != null && sig.slowMs && sig.rtMs > sig.slowMs) return 2;
  return 3;
}

/** Lesson-end rating of a newly taught item from all its first attempts in the lesson. */
export function lessonGrade(firsts: Signal[], lastCorrect: boolean): Grade {
  const errors = firsts.filter((s) => !s.correct || s.gaveUp).length;
  if (!lastCorrect || errors >= 2) return 1;
  if (errors === 1 || firsts.some((s) => s.hint || s.selfGrade === 2 || s.hardCap)) return 2;
  if (firsts.some((s) => s.selfGrade === 1)) return 2;
  return 3;
}

/** Strength label for the word book. */
export function strength(c: CardState | undefined): 'new' | 'learning' | 'young' | 'mature' | 'leech' {
  if (!c || c.st === 0) return 'new';
  if (c.ss === 3) return 'leech';
  if (c.st === 1 || c.st === 3) return 'learning';
  return c.s >= 21 ? 'mature' : 'young';
}
