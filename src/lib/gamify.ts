// XP, goal tiers, levels and streak rules (pure, unit-tested). Numbers follow
// docs/research/srs-gamification.md §5; tune them here only.
// Hard rules: no hearts/energy, no purchases or leagues, XP never deducted, no loss-framed copy.
import type { DayKey, DayStats, GoalTier, Stats, Streak } from '../types/state';
import { addDays, diffDays, weekStart } from './dates';
import type { Format } from './srs';

export interface TierInfo {
  label: string;
  xp: number;
  minutes: string;
  newJa: number;
  newEn: number;
  /** new vocabulary-deck words per day (TOEIC / 어휘), on top of lessons */
  newDeck: number;
  /** FSRS review budget per day (both languages) */
  budget: number;
}

export const TIERS: Record<GoalTier, TierInfo> = {
  // newDeck = TOEIC/어휘 단어장 new words per day (on top of lessons); budgets include their reviews (~7 reviews/day per new item/day)
  light: { label: '가볍게', xp: 60, minutes: '8–10분', newJa: 3, newEn: 2, newDeck: 3, budget: 60 },
  steady: { label: '꾸준히', xp: 120, minutes: '18–22분', newJa: 5, newEn: 4, newDeck: 5, budget: 120 },
  hard: { label: '열심히', xp: 180, minutes: '25–30분', newJa: 7, newEn: 5, newDeck: 8, budget: 150 },
  intense: { label: '몰입', xp: 280, minutes: '35–45분', newJa: 10, newEn: 8, newDeck: 10, budget: 220 },
};

export const XP = {
  /** first-try correct, by format family */
  format: { recog: 1, guided: 2, recall: 3, speak: 3 } as Record<Format, number>,
  /** correct on a re-drill after an error */
  redrill: 1,
  lesson: 10,
  perfect: 5,
  /** review round completed (12 items, or all due) — no perfect bonus for reviews */
  round: 5,
  /** at least one qualifying activity in each language today (once a day) */
  bothLangs: 15,
  checkpointDone: 20,
  checkpointPass: 30,
  /** AI hand-off marked done (at most aiPerDay a day) */
  ai: 10,
  aiPerDay: 2,
};

/** A review round counts for the streak and the +5 bonus at this size (or when every due item was done). */
export const ROUND_SIZE = 12;
export const MAX_FREEZES = 2;
export const START_FREEZES = 1;
/** study days in a Monday–Sunday week that earn one streak protection */
export const FREEZE_WEEK_DAYS = 5;
/** a broken streak can be repaired within this many days … */
export const REPAIR_WINDOW = 2;
/** … at most once per this many days */
export const REPAIR_COOLDOWN = 30;

export function emptyDay(): DayStats {
  return {
    xp: { en: 0, ja: 0 },
    sessions: 0,
    seconds: { en: 0, ja: 0 },
    newItems: { en: 0, ja: 0 },
    reviews: { en: 0, ja: 0 },
    done: [],
    qualified: false,
    rounds: 0,
    ai: 0,
    bonus: false,
  };
}

/** Old or partial day records → full shape. */
export function normDay(d: Partial<DayStats> | undefined): DayStats {
  const e = emptyDay();
  if (!d) return e;
  const two = (v: unknown) => (typeof v === 'number' ? { en: v, ja: 0 } : { en: 0, ja: 0, ...((v as object) ?? {}) });
  return {
    ...e,
    ...d,
    xp: { ...e.xp, ...(d.xp ?? {}) },
    seconds: two(d.seconds),
    newItems: two(d.newItems),
    reviews: two(d.reviews),
    done: d.done ?? [],
  } as DayStats;
}

export function emptyStats(): Stats {
  return {
    totalXp: 0,
    days: {},
    streak: { current: 0, longest: 0, lastDay: null, freezes: START_FREEZES, frozenDays: [] },
    achievements: {},
    counters: {},
  };
}

export function dayXp(d: DayStats | undefined): number {
  return d ? d.xp.en + d.xp.ja : 0;
}

export interface StreakEvent {
  type: 'streak-started' | 'streak-extended' | 'freeze-used' | 'freeze-earned' | 'streak-reset' | 'streak-repaired';
  value: number;
}

/** Weekly protection reward: each completed Mon–Sun week with ≥ 5 qualified days earns one (max 2). */
function creditWeeks(s: Streak, days: Record<DayKey, DayStats>, today: DayKey, events: StreakEvent[]): void {
  const lastFullWeek = addDays(weekStart(today), -7);
  let w = s.weekChecked ? addDays(s.weekChecked, 7) : lastFullWeek;
  for (let guard = 0; diffDays(w, lastFullWeek) >= 0 && guard < 60; guard++, w = addDays(w, 7)) {
    let n = 0;
    for (let i = 0; i < 7; i++) if (days[addDays(w, i)]?.qualified) n++;
    if (n >= FREEZE_WEEK_DAYS && s.freezes < MAX_FREEZES) {
      s.freezes += 1;
      events.push({ type: 'freeze-earned', value: s.freezes });
    }
    s.weekChecked = w;
  }
}

/**
 * Registers the first qualifying activity of `today`. Missed days are bridged automatically with
 * earned protections (streak kept, not grown); otherwise the streak restarts and can be repaired.
 */
export function touchStreak(streak: Streak, days: Record<DayKey, DayStats>, today: DayKey): { streak: Streak; events: StreakEvent[] } {
  const events: StreakEvent[] = [];
  if (streak.lastDay === today) return { streak, events };
  const s: Streak = { ...streak, frozenDays: streak.frozenDays.slice(-90) };
  creditWeeks(s, days, today, events);
  if (!s.lastDay) {
    s.current = 1;
    events.push({ type: 'streak-started', value: 1 });
  } else {
    const gap = diffDays(s.lastDay, today);
    if (gap <= 0) return { streak, events };
    const missed = gap - 1;
    if (missed === 0) {
      s.current += 1;
      events.push({ type: 'streak-extended', value: s.current });
    } else if (missed <= s.freezes) {
      for (let i = 1; i <= missed; i++) s.frozenDays.push(addDays(s.lastDay, i));
      s.freezes -= missed;
      s.current += 1;
      events.push({ type: 'freeze-used', value: missed });
      events.push({ type: 'streak-extended', value: s.current });
    } else {
      if (s.current >= 2) {
        s.broken = { value: s.current, on: today };
        events.push({ type: 'streak-reset', value: s.current });
      } else s.broken = undefined;
      s.current = 1;
      events.push({ type: 'streak-started', value: 1 });
    }
  }
  s.lastDay = today;
  s.longest = Math.max(s.longest, s.current);
  return { streak: s, events };
}

/** The repair mission (2 review rounds + 1 lesson in one day) is open. */
export function repairOpen(s: Streak, today: DayKey): boolean {
  if (!s.broken) return false;
  if (diffDays(s.broken.on, today) > REPAIR_WINDOW) return false;
  return !s.repairedOn || diffDays(s.repairedOn, today) >= REPAIR_COOLDOWN;
}

export function repairProgress(d: DayStats | undefined): { rounds: number; lesson: boolean; done: boolean } {
  const rounds = d?.rounds ?? 0;
  const lesson = !!d?.done.some((x) => /^(lesson|story|kana|deck):/.test(x));
  return { rounds, lesson, done: rounds >= 2 && lesson };
}

/** Restores a broken streak: the old run continues through the missed days. */
export function applyRepair(s: Streak, today: DayKey, days: Record<DayKey, DayStats>): { streak: Streak; events: StreakEvent[] } {
  if (!s.broken || !repairOpen(s, today)) return { streak: s, events: [] };
  // the gap before the restart counts as covered: back to the last study day, at most as far as frozenDays is kept
  const gap: DayKey[] = [];
  for (let i = 1; i <= 90; i++) {
    const d = addDays(s.broken.on, -i);
    if (days[d]?.qualified || s.frozenDays.includes(d)) break;
    gap.unshift(d);
  }
  const n: Streak = { ...s, frozenDays: [...s.frozenDays, ...gap] };
  n.current = s.broken.value + s.current;
  n.longest = Math.max(n.longest, n.current);
  n.broken = undefined;
  n.repairedOn = today;
  return { streak: n, events: [{ type: 'streak-repaired', value: n.current }] };
}

/**
 * Streak as displayed today. Missed days are bridged only with the next activity (touchStreak), which first credits
 * the protection of a full week. Both are counted here already: a streak that activity will bridge never shows as 0
 * before it, and `freezes` never offers a protection that a missed day has used up. The widget says the same (§3.22).
 */
export function liveStreak(
  streak: Streak,
  today: DayKey,
  days: Record<DayKey, DayStats>,
): { current: number; doneToday: boolean; atRisk: boolean; freezes: number } {
  const { current, freezes, lastDay } = streak;
  if (!lastDay) return { current: 0, doneToday: false, atRisk: false, freezes };
  const gap = diffDays(lastDay, today);
  if (gap <= 0) return { current, doneToday: true, atRisk: false, freezes }; // < 0: the clock was set back, a lesson adds nothing
  const missed = gap - 1;
  if (!missed) return { current, doneToday: false, atRisk: true, freezes };
  const soon = { ...streak };
  creditWeeks(soon, days, today, []);
  if (missed <= soon.freezes) return { current, doneToday: false, atRisk: true, freezes: soon.freezes - missed };
  return { current: 0, doneToday: false, atRisk: false, freezes };
}

/** Days with a qualifying activity among the last n days. */
export function consistency(days: Record<DayKey, DayStats>, today: DayKey, n = 30): number {
  let c = 0;
  for (let i = 0; i < n; i++) if (days[addDays(today, -i)]?.qualified) c++;
  return c;
}

export function totalStudyDays(days: Record<DayKey, DayStats>): number {
  return Object.values(days).filter((d) => d.qualified).length;
}

/** Level n needs 50·n·(n−1) total XP (L2 = 100, L10 = 4,500, L30 = 43,500). */
export function levelFor(totalXp: number): { level: number; into: number; need: number; title: string } {
  let level = 1;
  while (50 * (level + 1) * level <= totalXp && level < 99) level++;
  const floor = 50 * level * (level - 1);
  const next = 50 * (level + 1) * level;
  return { level, into: totalXp - floor, need: next - floor, title: levelTitle(level) };
}

const TITLES: [number, string][] = [
  [45, '랭 마스터'],
  [40, '언어 탐험가'],
  [35, '이중언어 연구자'],
  [30, '국제 협업자'],
  [25, '학회 발표자'],
  [20, '토론 참가자'],
  [15, '현지 생활자'],
  [10, '여행 회화러'],
  [5, '꾸준한 학습자'],
  [1, '새싹 학습자'],
];

export function levelTitle(level: number): string {
  return TITLES.find(([min]) => level >= min)?.[1] ?? '새싹 학습자';
}
