// Pure helpers behind the Today screen (#/): which cards to show and what a task tap should do.
// The plan itself comes from engine/plan.ts (todayPlan); this file only interprets it.
import type { Lang } from '../types/content';
import type { DayKey, DayStats, PersistedState } from '../types/state';
import type { PlanBlock, PlanTask, TodayPlan } from '../engine/plan';
import { findLesson } from '../lib/content';
import { addDays, dayKey, diffDays, weekStart } from '../lib/dates';
import { dayXp, normDay } from '../lib/gamify';

export const LANG_KO: Record<Lang, string> = { en: '영어', ja: '일본어' };

/** Activity tags that count toward the both-languages bonus (same rule as the store's recordSession). */
const QUALIFYING = /^(lesson|story|kana|deck|unitReview|review|checkpoint|mistakes|listening|speaking|practice|reteach):(en|ja)$/;

/** Languages with a qualifying activity on that day. */
export function studiedLangs(day: DayStats | undefined): Set<Lang> {
  const out = new Set<Lang>();
  for (const tag of day?.done ?? []) {
    const m = QUALIFYING.exec(tag);
    if (m) out.add(m[2] as Lang);
  }
  return out;
}

function activeDay(d: DayStats | undefined): boolean {
  return !!d && (d.qualified || d.sessions > 0);
}

/** Earliest study day on record (null = none). */
export function firstStudyDay(days: Record<DayKey, DayStats>): DayKey | null {
  let first: DayKey | null = null;
  for (const [k, d] of Object.entries(days)) if (activeDay(d) && (!first || k < first)) first = k;
  return first;
}

/** Nothing learned yet: the Today screen shows the first-day welcome instead of the plan. */
export function isFreshStart(s: PersistedState): boolean {
  return (
    Object.keys(s.cards).length === 0 &&
    Object.keys(s.progress.lessons).length === 0 &&
    Object.keys(s.progress.kana).length === 0 &&
    s.stats.totalXp === 0
  );
}

export interface WeeklyCard {
  /** Monday of the current week (markWeeklySeen key) */
  monday: DayKey;
  days: number;
  xp: number;
  minutes: number;
}

/** "지난주 리포트" card: shown from Monday until the report is opened, if last week had any study. */
export function weeklyReportCard(s: PersistedState, today: DayKey): WeeklyCard | null {
  const monday = weekStart(today);
  if (s.progress.weeklySeen === monday) return null;
  const prev = addDays(monday, -7);
  let days = 0;
  let xp = 0;
  let seconds = 0;
  for (let i = 0; i < 7; i++) {
    const raw = s.stats.days[addDays(prev, i)];
    if (!raw) continue;
    const d = normDay(raw);
    if (activeDay(d)) days++;
    xp += dayXp(d);
    seconds += d.seconds.en + d.seconds.ja;
  }
  return days > 0 ? { monday, days, xp, minutes: Math.round(seconds / 60) } : null;
}

export interface BackupReminder {
  /** days since the last backup; null = never backed up */
  daysSince: number | null;
}

/**
 * Backup reminder: there is data and the last backup (or, if never backed up, the first study day)
 * is at least settings.backupRemindDays old. 0 or less turns reminders off.
 */
export function backupReminder(s: PersistedState, today: DayKey): BackupReminder | null {
  const remind = s.settings.backupRemindDays;
  if (!(remind > 0)) return null;
  const hasData = Object.keys(s.cards).length > 0 || s.stats.totalXp > 0;
  if (!hasData) return null;
  const last = s.progress.lastBackupAt;
  if (last) {
    const since = diffDays(dayKey(last), today);
    return since >= remind ? { daysSince: since } : null;
  }
  const first = firstStudyDay(s.stats.days);
  if (first && diffDays(first, today) < remind) return null;
  return { daysSince: null };
}

/** Lesson id of a lesson task ("lesson:<id>"). */
export function lessonIdOf(task: PlanTask): string | null {
  return task.kind === 'lesson' && task.key.startsWith('lesson:') ? task.key.slice('lesson:'.length) : null;
}

/** A kana task that opens a kana lesson (not the "가나 레슨 완료" summary row). */
function isKanaLesson(task: PlanTask): boolean {
  return task.kind === 'kana' && /^#\/kana\/./.test(task.href);
}

/** A story lesson (dialogue, no new items) per the bundled manifest. */
export function isStoryLesson(lessonId: string): boolean {
  const found = findLesson(lessonId);
  return !!found?.unit.lessons[found.index]?.story;
}

/**
 * Tapping this task goes beyond today's new-item quota → ask first (never blocked silently). Used by
 * Today and by the result screen's "다음 학습", so both ask in the same cases.
 * - lesson: the language's lesson quota is used (block.newLeft === 0); story lessons add no items
 * - kana: the kana track has its own pace (one lesson a day) and today's is done
 * - deck: today's vocabulary-deck quota is used (deckQuotaLeft() === 0)
 */
export function needsQuotaConfirm(task: PlanTask, block: PlanBlock, deckLeft: number, isStory: (lessonId: string) => boolean): boolean {
  switch (task.kind) {
    case 'lesson': {
      const id = lessonIdOf(task);
      return block.newLeft === 0 && !(id && isStory(id));
    }
    case 'kana':
      return isKanaLesson(task) && task.done;
    case 'deck':
      return deckLeft === 0;
    default:
      return false;
  }
}

/** Where a task goes after "계속": deck tasks beyond the quota start learning more words right away. */
export function confirmedHref(task: PlanTask): string {
  return task.kind === 'deck' ? `${task.href}/learn?more=1` : task.href;
}

/** Why a task is not suggested right now (shown under dimmed rows); null = nothing to add. */
export function dimHint(task: PlanTask, block: PlanBlock, deckLeft: number): string | null {
  if (task.suggested || task.done) return null;
  if (block.backlog) return '복습 먼저 하면 좋아요';
  // catch-up mode after today's review budget is used up: new lessons pause until the backlog shrinks
  if (block.catchUp) return '오늘 복습 목표는 채웠어요 · 새 레슨은 쉬어 가도 돼요';
  if (task.kind === 'lesson' && block.newLeft === 0) return '오늘 새 항목 목표를 채웠어요';
  if (task.kind === 'deck') return deckLeft === 0 ? null : '복습 먼저 하면 좋아요';
  if (task.kind === 'lesson') return '내일 복습이 많아서 오늘은 복습 위주가 좋아요';
  return '복습 먼저 하면 좋아요';
}

/** The first suggested task that is not done yet, in study order. */
export function nextSuggested(plan: TodayPlan): PlanTask | null {
  for (const b of plan.blocks) for (const t of b.tasks) if (t.suggested && !t.done) return t;
  return null;
}

/** One calm line about the streak under the greeting. */
export function streakCaption(st: TodayPlan['streak'], everStudied: boolean): string {
  if (st.doneToday) return st.current > 1 ? `연속 ${st.current}일째 학습했어요` : '오늘 학습을 시작했어요';
  if (st.atRisk) return `오늘 학습하면 ${st.current + 1}일째`;
  return everStudied ? '오늘 학습으로 새 기록을 시작해요' : '오늘 첫 학습을 시작해 볼까요?';
}

/** Greeting by Korean time of day (study day starts at 04:00). */
export function greeting(hour: number): string {
  if (hour >= 4 && hour < 11) return '좋은 아침이에요';
  if (hour >= 11 && hour < 17) return '좋은 오후예요';
  return '좋은 저녁이에요';
}
