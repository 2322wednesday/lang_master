import { describe, expect, it } from 'vitest';
import type { ChoiceStep, Outcome, Session } from '../engine/types';
import { examMistakes, sectionScores } from './checkpoint';

function q(key: string, section?: string): ChoiceStep {
  return {
    kind: 'choice',
    mode: 'test',
    key,
    lang: 'ja',
    itemIds: [],
    section,
    instruction: '',
    prompt: '?',
    promptLang: 'ko',
    choices: [
      { text: 'a', lang: 'ko' },
      { text: 'b', lang: 'ko' },
    ],
    answer: 0,
  };
}

function out(key: string, correct: boolean): Outcome {
  return { key, itemIds: [], correct, format: 'recog', rtMs: null, given: correct ? 'a' : 'b', expected: 'a', prompt: '?' };
}

const session: Session = {
  id: 'checkpoint:cp1',
  type: 'checkpoint',
  lang: 'ja',
  title: 'N5 체크포인트 1',
  steps: [q('k1', '어휘'), q('k2', '어휘'), q('k3', '문법'), q('k4', '듣기')],
  newItemIds: [],
  reviewItemIds: [],
  xpBase: 0,
  retryWrong: false,
  passScore: 70,
};

describe('sectionScores', () => {
  it('scores sections in order and counts unanswered steps as wrong', () => {
    const s = sectionScores(session, [out('k1', true), out('k2', false), out('k3', true)]);
    expect(s).toEqual([
      { title: '어휘', correct: 1, total: 2 },
      { title: '문법', correct: 1, total: 1 },
      { title: '듣기', correct: 0, total: 1 },
    ]);
  });

  it('uses the first answer of a key only', () => {
    const s = sectionScores(session, [out('k1', false), out('k1', true)]);
    expect(s[0]).toEqual({ title: '어휘', correct: 0, total: 2 });
  });
});

describe('examMistakes', () => {
  it('lists wrong and unanswered steps with their section', () => {
    const m = examMistakes(session, [out('k1', true), out('k2', false), out('k3', true)]);
    expect(m.map((x) => [x.step.key, x.section, x.outcome?.given])).toEqual([
      ['k2', '어휘', 'b'],
      ['k4', '듣기', undefined],
    ]);
  });
});
