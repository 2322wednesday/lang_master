// Answer checking (pure, unit-tested).
import type { Lang } from '../types/content';
import { plain } from '../lib/ruby';
import { similarity } from '../lib/speech';
import type { BuildStep, ChoiceStep, SpeakStep, TypeStep } from './types';

export interface Graded {
  correct: boolean;
  typo?: boolean;
  given: string;
  expected: string;
}

const CONTRACTIONS: [RegExp, string][] = [
  [/\bi'm\b/g, 'i am'],
  [/\byou're\b/g, 'you are'],
  [/\bwe're\b/g, 'we are'],
  [/\bthey're\b/g, 'they are'],
  [/\bit's\b/g, 'it is'],
  [/\bthat's\b/g, 'that is'],
  [/\bthere's\b/g, 'there is'],
  [/\bwhat's\b/g, 'what is'],
  [/\blet's\b/g, 'let us'],
  [/\bcan't\b/g, 'cannot'],
  [/\bwon't\b/g, 'will not'],
  [/\bshan't\b/g, 'shall not'],
  [/\b(\w+)n't\b/g, '$1 not'],
  [/\b(\w+)'ll\b/g, '$1 will'],
  [/\b(\w+)'ve\b/g, '$1 have'],
  [/\b(\w+)'d\b/g, '$1 would'],
  [/\b(\w+)'re\b/g, '$1 are'],
];

/** Normalization for comparing answers: ruby → plain, lowercase, unify quotes, strip punctuation/extra spaces. */
export function normalizeAnswer(s: string, lang: Lang, expand = true): string {
  let t = plain(s).normalize('NFKC').toLowerCase().replace(/[’‘`´]/g, "'");
  if (lang === 'en' && expand) for (const [re, r] of CONTRACTIONS) t = t.replace(re, r);
  t = t.replace(/[.,!?;:"“”()[\]…。、！？「」『』（）・〜~—–-]/g, ' ');
  if (lang === 'ja') t = t.replace(/\s+/g, '');
  else t = t.replace(/\s+/g, ' ').trim();
  return t;
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

export function gradeChoice(step: ChoiceStep, picked: number): Graded {
  return {
    correct: picked === step.answer,
    given: step.choices[picked]?.text ?? '',
    expected: step.choices[step.answer]?.text ?? '',
  };
}

export function joinChunks(chunks: string[], lang: Lang): string {
  return lang === 'ja' ? chunks.join('') : chunks.join(' ');
}

export function gradeBuild(step: BuildStep, chunks: string[]): Graded {
  const given = joinChunks(chunks, step.lang);
  const g = normalizeAnswer(given, step.lang);
  const ok = step.answers.some((a) => normalizeAnswer(joinChunks(a, step.lang), step.lang) === g);
  return { correct: ok, given: plain(given), expected: plain(joinChunks(step.answers[0], step.lang)) };
}

/** Typed English answers: exact after normalization, or one small typo (two for long answers). */
export function gradeType(step: TypeStep, input: string): Graded {
  const g = normalizeAnswer(input, 'en');
  let best = Infinity;
  for (const a of step.answers) {
    const n = normalizeAnswer(a, 'en');
    if (n === g) return { correct: true, given: input.trim(), expected: step.answers[0] };
    best = Math.min(best, levenshtein(n, g));
  }
  const len = normalizeAnswer(step.answers[0], 'en').length;
  const allowed = len >= 16 ? 2 : len >= 6 ? 1 : 0;
  if (g.length > 0 && best <= allowed) return { correct: true, typo: true, given: input.trim(), expected: step.answers[0] };
  return { correct: false, given: input.trim(), expected: step.answers[0] };
}

export const SPEAK_PASS = 0.75;

export function gradeSpeak(step: SpeakStep, heard: string[]): Graded & { score: number } {
  const score = similarity(heard, step.text, step.lang);
  return { correct: score >= SPEAK_PASS, score, given: heard[0] ?? '', expected: plain(step.text) };
}
