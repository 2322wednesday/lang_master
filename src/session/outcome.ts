// Outcome objects of the session player (pure): every field of engine Outcome filled explicitly.
import type { GradedStep, MatchStep, Outcome } from '../engine/types';
import { formatOf, slowOf } from '../engine/types';
import { promptText } from './describe';
import type { MatchPairResult, StepResult } from './types';

/** Replays of the prompt audio (the first play is free) from which a correct answer counts as Hard. */
export const HARD_CAP_REPLAYS = 3;

export interface OutcomeCtx {
  /** the queue entry is a re-drill after an earlier wrong answer */
  redrill: boolean;
  rtMs: number | null;
  /** prompt-audio plays during the step (auto-play included) */
  plays: number;
}

/**
 * Outcome of one answered step. hardCap (≥ 3 replays) is only set on correct answers:
 * the rating caps a correct answer at Hard, a wrong answer stays Again.
 */
export function stepOutcome(step: GradedStep, r: StepResult, ctx: OutcomeCtx): Outcome {
  const replays = Math.max(0, ctx.plays - 1);
  return {
    key: step.key,
    itemIds: [...step.itemIds],
    correct: r.correct,
    redrill: ctx.redrill,
    nearMiss: r.correct && !!r.nearMiss,
    hint: !!r.hint,
    gaveUp: !!r.gaveUp,
    selfGrade: r.selfGrade,
    hardCap: r.correct && replays >= HARD_CAP_REPLAYS,
    mismatched: false,
    format: formatOf(step),
    rtMs: ctx.rtMs,
    slowMs: slowOf(step) ?? undefined,
    given: r.given,
    expected: r.expected,
    prompt: promptText(step),
    confusedWith: r.correct ? undefined : r.confusedWith,
  };
}

/**
 * A finished match exercise: one correct outcome per pair (every pair ends matched). A mismatched pair is
 * capped at Hard for scheduling and flagged `mismatched`: it does not count as right the first time.
 */
export function matchOutcomes(step: MatchStep, pairs: readonly MatchPairResult[], redrill: boolean): Outcome[] {
  const format = formatOf(step);
  const slowMs = slowOf(step) ?? undefined;
  return pairs.map((p) => ({
    key: `${step.key}#${p.id}`,
    itemIds: [p.id],
    correct: true,
    redrill,
    nearMiss: false,
    hint: false,
    gaveUp: false,
    selfGrade: undefined,
    hardCap: p.mismatched,
    mismatched: p.mismatched,
    format,
    // the time of a whole board says nothing about one pair
    rtMs: null,
    slowMs,
    given: `${p.left} = ${p.right}`,
    expected: `${p.left} = ${p.right}`,
    prompt: `짝 맞추기: ${p.left}`,
    confusedWith: undefined,
  }));
}
