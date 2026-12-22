// "Claude 연결 테스트" decision logic (docs/research/claude-handoff.md, Recommendation 2; SPEC §3.18).
// Pure: the wizard screen (screens/ClaudeTest.tsx) records the learner's answers in `Runs`; these
// functions pick the next step and the settings to save.
import { MAX_URL_LEN_DEFAULT, type ClaudeRoute } from '../ai/handoff';

/**
 * intro → u1 (universal link, Claude in the background) → u2 (universal link after force-quitting Claude)
 *       → s1/s2 (claude:// scheme, only when the universal link did not pass both runs)
 *       → long (≈1,500 Korean chars through the passing route) → medium (only when long was cut)
 *       → extra (optional: share sheet, Safari) → summary
 */
export type StepId = 'intro' | 'u1' | 'u2' | 's1' | 's2' | 'long' | 'medium' | 'extra' | 'summary';
export type RunStepId = 'u1' | 'u2' | 's1' | 's2';
export type LengthStepId = 'long' | 'medium';

/** Was the test sentence in the Claude composer? */
export type FillAnswer = 'filled' | 'empty' | 'web' | 'nothing';
/** Was the end marker of a long prompt visible? */
export type LengthAnswer = 'marker' | 'cut' | 'empty' | 'nothing';
export type SafariAnswer = 'filled' | 'login' | 'nothing';
export type ShareAnswer = 'filled' | 'sent' | 'missing' | 'unsupported';

export interface Runs {
  u1?: FillAnswer;
  u2?: FillAnswer;
  s1?: FillAnswer;
  s2?: FillAnswer;
  long?: LengthAnswer;
  medium?: LengthAnswer;
  safari?: SafariAnswer;
  share?: ShareAnswer;
}

export const LONG_MARKER = '끝-1500';
export const MEDIUM_CHARS = 850;
export const MEDIUM_MARKER = `끝-${MEDIUM_CHARS}`;
export const LONG_URL_LEN = 12000;
export const SHORT_URL_LEN = 4000;

export function isRunStep(step: StepId): step is RunStepId {
  return step === 'u1' || step === 'u2' || step === 's1' || step === 's2';
}

export function isLengthStep(step: StepId): step is LengthStepId {
  return step === 'long' || step === 'medium';
}

/** Route the hand-off buttons use: universal if both step-1 runs passed, else scheme if step 2 passed, else copy. */
export function routeOf(r: Runs): ClaudeRoute {
  if (r.u1 === 'filled' && r.u2 === 'filled') return 'universal';
  if (r.s1 === 'filled' && r.s2 === 'filled') return 'scheme';
  return 'copy';
}

/** URL budget: 12,000 when the long prompt arrived whole, 4,000 when even a template-sized one was cut, else 8,000. */
export function maxUrlLenOf(r: Runs): number {
  if (routeOf(r) === 'copy') return MAX_URL_LEN_DEFAULT;
  if (r.long === 'marker') return LONG_URL_LEN;
  if (r.long && r.medium && r.medium !== 'marker') return SHORT_URL_LEN;
  return MAX_URL_LEN_DEFAULT;
}

/** Safari fallback result, or undefined when it was not tested (keep the previous value). */
export function safariOkOf(r: Runs): boolean | undefined {
  return r.safari === undefined ? undefined : r.safari === 'filled';
}

export function nextStep(step: StepId, r: Runs): StepId {
  switch (step) {
    case 'intro':
      return 'u1';
    case 'u1':
      return r.u1 === 'filled' ? 'u2' : 's1';
    case 'u2':
      return r.u2 === 'filled' ? 'long' : 's1';
    case 's1':
      return r.s1 === 'filled' ? 's2' : 'extra';
    case 's2':
      return r.s2 === 'filled' ? 'long' : 'extra';
    case 'long':
      return r.long === 'marker' ? 'extra' : 'medium';
    case 'medium':
      return 'extra';
    case 'extra':
    case 'summary':
      return 'summary';
  }
}

/** Answers recorded by a step (cleared when the learner goes back to it). */
export function answerKeys(step: StepId): (keyof Runs)[] {
  if (isRunStep(step) || isLengthStep(step)) return [step];
  if (step === 'extra') return ['safari', 'share'];
  return [];
}

/** Progress group of a step for the "n/4" indicator: 1 기본 링크 · 2 앱 링크 · 3 길이 · 4 추가 확인. */
export function stepGroup(step: StepId): number {
  if (step === 'u1' || step === 'u2') return 1;
  if (step === 's1' || step === 's2') return 2;
  if (step === 'long' || step === 'medium') return 3;
  if (step === 'extra' || step === 'summary') return 4;
  return 0;
}
export const STEP_GROUPS = 4;

/**
 * ≈850 Korean characters ending with "끝-850": a URL just under the default 8,000-character budget, used
 * when the 1,500-character prompt was cut (if this one is cut too, the budget drops to 4,000).
 */
export function mediumTestPrompt(): string {
  const head = '[Lang Master 보통 길이 테스트] 보내지 마세요.\n';
  const filler = '평소질문길이가끝까지들어가는지확인하려고넣은테스트문장이에요';
  let body = '';
  while (Array.from(body).length < MEDIUM_CHARS) body += filler;
  return head + Array.from(body).slice(0, MEDIUM_CHARS).join('') + `\n${MEDIUM_MARKER}`;
}

