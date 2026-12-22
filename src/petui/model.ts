// Pure helpers for the pet screens (Today card, session pet, result, 나, settings). The growth rules
// themselves live in src/pet/pet.ts; this file only turns them into short Korean copy and the few
// numbers the screens show. No React, no store: unit-tested in model.test.ts.
import type { DayKey, Stats } from '../types/state';
import { dayKey, diffDays } from '../lib/dates';
import {
  growthEvents,
  growthMessage,
  josa,
  levelInfo,
  normalizePetName,
  pendingGrowth,
  stageFor,
  STAGES,
  type GrowthStep,
  type PetExpression,
  type PetLevelInfo,
  type PetStage,
  type PetState,
} from '../pet/pet';

const fmt = (n: number) => Math.max(0, Math.round(n)).toLocaleString('ko-KR');

/** "아기 · Lv 3" (the egg: just "알"). */
export function stageMeta(info: Pick<PetLevelInfo, 'stage' | 'stageName' | 'level'>): string {
  return info.stage === 0 ? info.stageName : `${info.stageName} · Lv ${info.level}`;
}

export interface GrowthLine {
  /** 0..1 for the bar */
  progress: number;
  /** "어린이까지 320 XP · 약 3일" */
  text: string;
}

/**
 * The line under the growth bar. Egg: what hatches it. 아기 / 어린이: XP to the next stage and, at the
 * daily goal's pace, about how many study days (levelInfo(totalXp, goalXp)). 청소년 (final form): the
 * level only — XP to the next level.
 */
export function growthLine(info: PetLevelInfo): GrowthLine {
  if (info.stage === 0) return { progress: info.next?.progress ?? 0, text: '첫 레슨을 끝내면 알이 깨어나요' };
  const next = info.next;
  if (info.final || !next) return { progress: info.progress, text: `Lv ${info.level + 1}까지 ${fmt(info.need - info.into)} XP` };
  const pace = next.days === undefined ? '' : next.days <= 1 ? ' · 거의 다 왔어요' : ` · 약 ${next.days}일`;
  return { progress: next.progress, text: `${next.name}까지 ${fmt(next.xpLeft)} XP${pace}` };
}

/** levelInfo + growthLine in one call (goalXp = the daily goal: the pace of the days estimate). */
export function petProgress(totalXp: number, goalXp: number): PetLevelInfo & { line: GrowthLine } {
  const info = levelInfo(totalXp, goalXp);
  return { ...info, line: growthLine(info) };
}

/** "어린이로" / "청소년으로": 로 after a vowel or ㄹ, otherwise 으로. */
function ro(word: string): string {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  const final = c >= 0 && c < 11172 ? c % 28 : 0;
  return final === 0 || final === 8 ? '로' : '으로';
}

/**
 * The bar of a stage that is still on screen while its hatch / evolution has not been shown yet: full,
 * "ready to grow". (The XP line would already name the stage after it and spoil the celebration.)
 */
export function readyLine(stage: PetStage): GrowthLine {
  if (stage === 0) return { progress: 1, text: '알이 깨어날 준비가 됐어요' };
  const next = STAGES[stage + 1];
  return { progress: 1, text: next ? `${next.name}${ro(next.name)} 자랄 준비가 됐어요` : '다 자랐어요' };
}

/** The growth bar for the stage on screen: the XP line, or readyLine while that stage is behind the XP. */
export function lineFor(shown: PetStage, prog: Pick<PetLevelInfo, 'stage'> & { line: GrowthLine }): GrowthLine {
  return shown < prog.stage ? readyLine(shown) : prog.line;
}

/** Highest stage whose celebration was shown (same rule as pet.ts: a record with only hatchedAt = 1; none = 0). */
export function seenStage(pet: PetState | undefined): PetStage {
  return pet?.seenStage ?? (pet?.hatchedAt !== undefined ? 1 : 0);
}

/**
 * The stage to draw outside a celebration: the last celebrated one while a hatch / evolution is still
 * waiting to be shown (pendingGrowth), otherwise the XP stage. So the cat never looks grown before its
 * celebration — e.g. a result screen left mid-hatch: the next session's top bar keeps the egg, and the
 * hatch plays on 오늘 or on the next result screen (both use the same rule).
 */
export function shownStage(pet: PetState | undefined, totalXp: number): PetStage {
  return pendingGrowth(pet, totalXp).steps.length ? seenStage(pet) : stageFor(totalXp);
}

/** Stage shown before step `i` of a celebration that starts at `start` (hatch → 1, evolve → its stage). */
export function stageBefore(steps: readonly GrowthStep[], i: number, start: PetStage): PetStage {
  let s = start;
  for (let k = 0; k < i && k < steps.length; k++) s = stageAfterStep(steps[k], s);
  return s;
}

export function stageAfterStep(step: GrowthStep, prev: PetStage): PetStage {
  if (step.kind === 'hatch') return 1;
  if (step.kind === 'evolve') return step.stage;
  return prev;
}

/** What the pet says while a hatch / evolution is still running (the result line comes after it). */
export function growthTeaser(step: GrowthStep, name: string): string {
  if (step.kind === 'hatch') return '어? 알이 흔들려요…!';
  if (step.kind === 'evolve') return `${name}${josa(name, '이/가')} 반짝반짝 빛나요…!`;
  return growthMessage(step, name);
}

export interface ResultGrowth {
  /** hatch / evolve steps not shown yet (this session's and any missed earlier), then this session's level-ups */
  steps: GrowthStep[];
  /** the stage shown before the first step (the last celebrated one) */
  start: PetStage;
  /** XP-based stage after the session */
  stage: PetStage;
  /** the egg hatches in this celebration */
  hatches: boolean;
}

/**
 * Celebrations for a result screen: XP went from `before` to `after` (stats.totalXp around finishSession).
 * Hatch / evolve come from what the pet record has not celebrated yet (so a hatch missed earlier — an old
 * save, a Claude check-in — plays here too, and nothing plays twice); level-ups from this session.
 */
export function resultGrowth(pet: PetState | undefined, before: number, after: number): ResultGrowth {
  const g = growthEvents(before, after);
  const pending = pendingGrowth(pet, Math.max(before, after));
  // an evolution already says its level-up (어린이 = Lv 5, 청소년 = Lv 10): only levels beyond it get a line
  const evolvedAt = Math.max(0, ...pending.steps.map((s) => (s.kind === 'evolve' ? STAGES[s.stage].minLevel : 0)));
  const levels = g.steps.filter((s) => s.kind === 'level' && s.level > evolvedAt);
  return { steps: [...pending.steps, ...levels], start: seenStage(pet), stage: stageFor(Math.max(before, after)), hatches: pending.hatched };
}

/**
 * Resting face during a session: the learner is studying right now, so never sleepy; happy once today's
 * XP (before this session + earned so far in it) reaches the goal.
 */
export function sessionRest(dayXpBefore: number, liveSessionXp: number, goalXp: number): PetExpression {
  return dayXpBefore + liveSessionXp >= Math.max(1, goalXp) ? 'happy' : 'normal';
}

/** First study day on record (oldest stats.days key with any activity), or null. */
export function firstStudyDay(stats: Pick<Stats, 'days'>): DayKey | null {
  let first: DayKey | null = null;
  for (const [k, d] of Object.entries(stats.days)) {
    const active = (d?.sessions ?? 0) > 0 || (d?.ai ?? 0) > 0 || (d?.xp?.en ?? 0) + (d?.xp?.ja ?? 0) > 0;
    if (active && (!first || k < first)) first = k;
  }
  return first;
}

/**
 * "함께한 지 n일": counted like Korean anniversaries (the first day is day 1) from whichever came first —
 * the pet record (onboarding) or the first study day (the cat grows with all XP, so a learner who studied
 * before the pet existed has been together with it since then).
 */
export function daysTogether(pet: PetState | undefined, stats: Pick<Stats, 'days'>, today: DayKey): number {
  const first = firstStudyDay(stats);
  const made = pet ? dayKey(pet.createdAt) : null;
  const since = first && made ? (first < made ? first : made) : (first ?? made);
  const start = since && since < today ? since : today;
  return diffDays(start, today) + 1;
}

/** "Lv 5부터" for a stage in the growth list (아기: "첫 레슨"). */
export function stageRequirement(stage: PetStage): string {
  if (stage === 0) return '처음';
  if (stage === 1) return '첫 레슨';
  return `Lv ${STAGES[stage].minLevel}부터`;
}

/** Grapheme count for the name field's counter (same rule as validatePetName). */
export function nameLength(raw: string): number {
  const s = normalizePetName(raw);
  if (!s) return 0;
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) return Array.from(new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(s)).length;
  return Array.from(s).length;
}
