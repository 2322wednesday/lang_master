// Checkpoint (exam mode) scoring helpers (pure): score per section and the wrong-answer review list.
import type { GradedStep, Outcome, Session } from '../engine/types';
import { isGraded } from '../engine/types';
import { stepKeyOf } from './queue';

export interface SectionScore {
  title: string;
  correct: number;
  total: number;
}

export interface ExamMistake {
  step: GradedStep;
  /** first answer given for this step (undefined: never answered) */
  outcome?: Outcome;
  section: string;
}

const DEFAULT_SECTION = '문제';

/** First outcome per outcome key, grouped by step key. */
function firstByStep(outcomes: readonly Outcome[]): Map<string, Outcome[]> {
  const seen = new Set<string>();
  const byStep = new Map<string, Outcome[]>();
  for (const o of outcomes) {
    if (seen.has(o.key)) continue;
    seen.add(o.key);
    const k = stepKeyOf(o.key);
    byStep.set(k, [...(byStep.get(k) ?? []), o]);
  }
  return byStep;
}

/** Score per section in order of appearance (an unanswered step counts as wrong). */
export function sectionScores(session: Session, outcomes: readonly Outcome[]): SectionScore[] {
  const byStep = firstByStep(outcomes);
  const sections = new Map<string, SectionScore>();
  for (const step of session.steps) {
    if (!isGraded(step)) continue;
    const title = step.section ?? DEFAULT_SECTION;
    const sc = sections.get(title) ?? { title, correct: 0, total: 0 };
    const os = byStep.get(step.key) ?? [];
    if (os.length) {
      sc.total += os.length;
      sc.correct += os.filter((o) => o.correct).length;
    } else sc.total += 1;
    sections.set(title, sc);
  }
  return [...sections.values()];
}

/** Steps answered wrong (or not at all) on the first try, in exam order. */
export function examMistakes(session: Session, outcomes: readonly Outcome[]): ExamMistake[] {
  const byStep = firstByStep(outcomes);
  const out: ExamMistake[] = [];
  for (const step of session.steps) {
    if (!isGraded(step)) continue;
    const os = byStep.get(step.key) ?? [];
    const wrong = os.find((o) => !o.correct);
    if (!os.length || wrong) out.push({ step, outcome: wrong, section: step.section ?? DEFAULT_SECTION });
  }
  return out;
}
