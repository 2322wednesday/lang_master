import { describe, expect, it } from 'vitest';
import type { Item } from '../types/content';
import type { ChoiceStep, IntroStep, MatchStep, Outcome, Session, Step, TipStep } from '../engine/types';
import {
  answeredSteps,
  isEmptySession,
  partialSession,
  progressOf,
  queueEntry,
  redrillPosition,
  remainingSteps,
  stepKeyOf,
  withRedrill,
} from './queue';

const item = (id: string): Item => ({ id, lang: 'ja', kind: 'word', text: id, meaning: id, examples: [] });
const intro = (id: string): IntroStep => ({ kind: 'intro', key: `intro:${id}`, lang: 'ja', itemIds: [id], item: item(id), showKoPron: false });
const tip: TipStep = { kind: 'tip', key: 'tip:g1', lang: 'ja', itemIds: [], grammar: { id: 'g1', title: 't', explanation: 'e', examples: [] } };
const choice = (key: string, ids: string[]): ChoiceStep => ({
  kind: 'choice',
  mode: 'meaning',
  key,
  lang: 'ja',
  itemIds: ids,
  instruction: '',
  choices: [
    { text: 'a', lang: 'ko' },
    { text: 'b', lang: 'ko' },
  ],
  answer: 0,
});
const match: MatchStep = {
  kind: 'match',
  key: 'gen:match:l1',
  lang: 'ja',
  itemIds: ['w1', 'w2', 'w3'],
  instruction: '',
  pairs: ['w1', 'w2', 'w3'].map((id) => ({ id, left: id, leftLang: 'ja' as const, right: id, rightLang: 'ko' as const })),
};
const outcome = (key: string, itemIds: string[], correct = true): Outcome => ({
  key,
  itemIds,
  correct,
  format: 'recog',
  rtMs: 1000,
  given: '',
  expected: '',
  prompt: '',
});
const session = (type: Session['type'], steps: Step[], extra: Partial<Session> = {}): Session => ({
  id: `${type}:x`,
  type,
  lang: 'ja',
  title: 't',
  steps,
  newItemIds: [],
  reviewItemIds: [],
  xpBase: 0,
  retryWrong: true,
  ...extra,
});

describe('re-drills', () => {
  it('goes three positions later the first time, then to the end', () => {
    expect(redrillPosition(10, 2, 0)).toBe(5);
    expect(redrillPosition(10, 8, 0)).toBe(10);
    expect(redrillPosition(10, 2, 1)).toBe(10);
  });

  it('inserts a marked entry without touching the others', () => {
    const q = ['a', 'b', 'c', 'd', 'e'].map((k) => queueEntry(choice(k, [])));
    const next = withRedrill(q, 0, q[0].step, 0);
    expect(next.map((e) => e.step.key)).toEqual(['a', 'b', 'c', 'a', 'd', 'e']);
    expect(next[3].redrill).toBe(true);
    expect(next[3].uid).not.toBe(q[0].uid);
    expect(q).toHaveLength(5);
  });
});

describe('progress', () => {
  it('counts graded steps only, the current one once answered', () => {
    const q = [queueEntry(tip), queueEntry(intro('w1')), queueEntry(choice('c1', ['w1'])), queueEntry(choice('c2', ['w1']))];
    expect(progressOf(q, 2, false)).toEqual({ done: 0, total: 2 });
    expect(progressOf(q, 2, true)).toEqual({ done: 1, total: 2 });
    expect(progressOf(q, 3, false, 4)).toEqual({ done: 5, total: 6 });
  });

  it('collapses match pairs into one answered step', () => {
    expect(stepKeyOf('gen:match:l1#w2')).toBe('gen:match:l1');
    expect(answeredSteps([outcome('gen:match:l1#w1', ['w1']), outcome('gen:match:l1#w2', ['w2']), outcome('c1', ['w1'])])).toBe(2);
  });
});

describe('remainingSteps', () => {
  const steps: Step[] = [tip, intro('w1'), choice('c1', ['w1']), intro('w2'), choice('c2', ['w2']), match, choice('c3', ['w1'])];

  it('skips answered keys, the cards before them and answered match exercises', () => {
    const done = [outcome('c1', ['w1']), outcome('gen:match:l1#w1', ['w1']), outcome('gen:match:l1#w2', ['w2'])];
    const left = remainingSteps(session('lesson', steps), done);
    expect(left.map((s) => s.key)).toEqual(['c2', 'c3']);
  });

  it('keeps everything without saved answers', () => {
    expect(remainingSteps(session('lesson', steps), [])).toHaveLength(steps.length);
  });

  it('skips items already answered in review sessions even with another step type', () => {
    const review = session('review', [choice('gen:meaning:w1', ['w1']), choice('gen:listen:w2', ['w2'])]);
    expect(remainingSteps(review, [outcome('gen:reverse:w1', ['w1'])]).map((s) => s.key)).toEqual(['gen:listen:w2']);
  });
});

describe('partialSession', () => {
  it('keeps new items that were shown or answered and review items that were answered', () => {
    const s = session('deck', [intro('w1'), choice('c1', ['w1']), intro('w2'), intro('w3'), choice('r1', ['old'])], {
      newItemIds: ['w1', 'w2', 'w3'],
      reviewItemIds: ['old', 'old2'],
    });
    const q = s.steps.map((st) => queueEntry(st));
    const p = partialSession(s, q, 3, [outcome('c1', ['w1'])]);
    expect(p.newItemIds).toEqual(['w1', 'w2']);
    expect(p.reviewItemIds).toEqual([]);
    expect(p.steps).toBe(s.steps);
    expect(p.partial).toBe(true); // finishSession: no completion bonus
    expect(s.partial).toBeUndefined();
  });
});

describe('isEmptySession', () => {
  it('is empty without questions, new cards or a story', () => {
    expect(isEmptySession(session('review', []))).toBe(true);
    expect(isEmptySession(session('lesson', [tip]))).toBe(true);
    expect(isEmptySession(session('deck', [intro('w1')]))).toBe(false);
    expect(isEmptySession(session('review', [choice('c', [])]))).toBe(false);
  });
});
