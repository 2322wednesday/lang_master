// Contracts between the session runner and the step views.

/** What a graded step view reports after "확인" (the runner adds key, format, timing, re-drill …). */
export interface StepResult {
  correct: boolean;
  /** the learner's answer as plain text (mistake log) */
  given: string;
  /** the canonical answer as plain text (mistake log) */
  expected: string;
  /** typed answer accepted with a small typo */
  nearMiss?: boolean;
  /** a penalised hint was used */
  hint?: boolean;
  /** "모르겠어요" */
  gaveUp?: boolean;
  /** speaking card self-check */
  selfGrade?: 1 | 2 | 3;
  /** the wrong choice stands for another item */
  confusedWith?: string;
  /** typed answers: the accepted answer closest to the input (diff in the feedback sheet) */
  closest?: string;
  /** no feedback sheet: the card itself already showed the answer (speaking cards) */
  skipFeedback?: boolean;
}

/** One pair of a finished match exercise. */
export interface MatchPairResult {
  id: string;
  left: string;
  right: string;
  /** mismatched at least once → hardCap (never Again) */
  mismatched: boolean;
}

/** Audio wiring every view with prompt audio receives. */
export interface AudioProps {
  /** play the prompt audio when the step appears (setting on + audio unlocked by a tap) */
  autoplay: boolean;
  /** a prompt-audio play started (auto or ▶ / 🐢); ≥ 3 replays cap the rating at Hard */
  onPlay: () => void;
  /** the automatic play started: response time pauses until it ends */
  onAutoplay: (done: Promise<void>) => void;
}

export interface GradedViewProps<S> extends AudioProps {
  step: S;
  /** after "확인": freeze the answer and show correctness */
  revealed: boolean;
  /** checkpoint exam mode: never reveal correctness */
  exam: boolean;
  onSubmit: (r: StepResult) => void;
}
