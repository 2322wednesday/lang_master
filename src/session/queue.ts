// Step queue of the session player (pure): re-drills, progress, resuming after a reload,
// and the "save what was done so far" session used when a review-type session ends early.
import type { Outcome, Session, SessionType, Step } from '../engine/types';
import { isGraded } from '../engine/types';

export interface QueueEntry {
  /** unique per queue position (React key; re-drills reuse the step key) */
  uid: string;
  step: Step;
  /** a re-ask after a wrong answer (practice only, not logged to FSRS) */
  redrill: boolean;
}

/** The first re-drill comes this many positions after the wrong step; later ones go to the end. */
export const REDRILL_GAP = 3;
/** At most this many re-drills per step key. */
export const MAX_REDRILLS = 3;

let seq = 0;
export function queueEntry(step: Step, redrill = false): QueueEntry {
  seq += 1;
  return { uid: `q${seq}`, step, redrill };
}

/** Position of a re-drill: `attempt` = re-drills of this key already scheduled. */
export function redrillPosition(length: number, index: number, attempt: number): number {
  return attempt === 0 ? Math.min(length, index + REDRILL_GAP) : length;
}

/** Inserts a re-drill of the step at `index` (the step itself is reshuffled by the caller). */
export function withRedrill(queue: QueueEntry[], index: number, retry: Step, attempt: number): QueueEntry[] {
  const at = redrillPosition(queue.length, index, attempt);
  return [...queue.slice(0, at), queueEntry(retry, true), ...queue.slice(at)];
}

/** Step key of an outcome: match pairs are recorded as "stepKey#pairId". */
export function stepKeyOf(outcomeKey: string): string {
  const i = outcomeKey.indexOf('#');
  return i < 0 ? outcomeKey : outcomeKey.slice(0, i);
}

/** Distinct graded steps answered (a match exercise counts once). */
export function answeredSteps(outcomes: readonly Outcome[]): number {
  return new Set(outcomes.map((o) => stepKeyOf(o.key))).size;
}

/** Progress bar: answered graded steps / graded steps (re-drills extend the total). */
export function progressOf(queue: readonly QueueEntry[], index: number, currentAnswered: boolean, base = 0): { done: number; total: number } {
  let total = base;
  let done = base;
  queue.forEach((e, i) => {
    if (!isGraded(e.step)) return;
    total += 1;
    if (i < index || (i === index && currentAnswered)) done += 1;
  });
  return { done, total };
}

/** Review-like sessions are rebuilt with fresh step types: an item already answered is skipped too. */
const RESUME_BY_ITEM = new Set<SessionType>(['review', 'listening', 'speaking']);

/**
 * Steps still to do after a reload ("이어서 하기"): answered keys are skipped, and so are the cards
 * that were shown before them (intro cards of answered items, tips and the story).
 */
export function remainingSteps(session: Session, outcomes: readonly Outcome[]): Step[] {
  if (!outcomes.length) return session.steps;
  const keys = new Set(outcomes.map((o) => stepKeyOf(o.key)));
  const items = new Set(outcomes.flatMap((o) => o.itemIds));
  const byItem = RESUME_BY_ITEM.has(session.type);
  return session.steps.filter((s) => {
    if (isGraded(s)) {
      if (keys.has(s.key)) return false;
      return !(byItem && s.itemIds.length > 0 && s.itemIds.every((id) => items.has(id)));
    }
    if (s.kind === 'intro') return !items.has(s.item.id);
    return false; // tips and stories come before the first question
  });
}

/**
 * The session as far as it went (finish early): only new items whose card was shown or answered
 * enter SRS, and only answered review items count (review round size).
 */
export function partialSession(session: Session, queue: readonly QueueEntry[], index: number, outcomes: readonly Outcome[]): Session {
  const answered = new Set(outcomes.flatMap((o) => o.itemIds));
  const shown = new Set(queue.slice(0, index).flatMap((e) => (e.step.kind === 'intro' ? [e.step.item.id] : [])));
  return {
    ...session,
    partial: true,
    newItemIds: session.newItemIds.filter((id) => shown.has(id) || answered.has(id)),
    reviewItemIds: session.reviewItemIds.filter((id) => answered.has(id)),
  };
}

/** Nothing to answer and nothing new to learn (e.g. no reviews due, no practice items yet). */
export function isEmptySession(session: Session): boolean {
  return !session.steps.some((s) => isGraded(s) || s.kind === 'intro' || s.kind === 'story');
}
