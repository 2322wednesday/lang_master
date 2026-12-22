import { describe, expect, it } from 'vitest';
import type { ChoiceStep, MatchStep, Outcome } from '../engine/types';
import { formatOf, slowOf } from '../engine/types';
import { matchOutcomes, stepOutcome } from './outcome';

const choice: ChoiceStep = {
  kind: 'choice',
  mode: 'listen',
  key: 'gen:listen:ja-u01-w01',
  lang: 'ja',
  itemIds: ['ja-u01-w01'],
  instruction: '듣고 알맞은 뜻을 고르세요',
  prompt: '{水|みず}',
  promptLang: 'ja',
  audio: ['みず'],
  hidePromptUntilAnswered: true,
  choices: [
    { text: '물', lang: 'ko', itemId: 'ja-u01-w01' },
    { text: '불', lang: 'ko', itemId: 'ja-u01-w02' },
  ],
  answer: 0,
};

const match: MatchStep = {
  kind: 'match',
  key: 'gen:match:ja-u01',
  lang: 'ja',
  itemIds: ['a', 'b'],
  instruction: '짝을 맞추세요',
  pairs: [
    { id: 'a', left: 'みず', leftLang: 'ja', right: '물', rightLang: 'ko' },
    { id: 'b', left: 'ひ', leftLang: 'ja', right: '불', rightLang: 'ko' },
  ],
};

const FIELDS: (keyof Outcome)[] = [
  'key',
  'itemIds',
  'correct',
  'redrill',
  'nearMiss',
  'hint',
  'gaveUp',
  'selfGrade',
  'hardCap',
  'mismatched',
  'format',
  'rtMs',
  'slowMs',
  'given',
  'expected',
  'prompt',
  'confusedWith',
];

describe('stepOutcome', () => {
  it('fills every Outcome field', () => {
    const o = stepOutcome(choice, { correct: true, given: '물', expected: '물' }, { redrill: false, rtMs: 1200, plays: 1 });
    for (const f of FIELDS) expect(o).toHaveProperty(f);
    expect(o).toMatchObject({
      key: choice.key,
      itemIds: ['ja-u01-w01'],
      correct: true,
      redrill: false,
      nearMiss: false,
      hint: false,
      gaveUp: false,
      hardCap: false,
      format: formatOf(choice),
      rtMs: 1200,
      slowMs: slowOf(choice) ?? undefined,
      given: '물',
      expected: '물',
    });
    expect(o.prompt).toContain('水');
    expect(o.prompt).not.toContain('{');
  });

  it('caps a correct answer after three replays, never a wrong one', () => {
    const ok = stepOutcome(choice, { correct: true, given: '물', expected: '물' }, { redrill: false, rtMs: null, plays: 4 });
    expect(ok.hardCap).toBe(true);
    const twoReplays = stepOutcome(choice, { correct: true, given: '물', expected: '물' }, { redrill: false, rtMs: null, plays: 3 });
    expect(twoReplays.hardCap).toBe(false);
    const bad = stepOutcome(choice, { correct: false, given: '불', expected: '물', confusedWith: 'ja-u01-w02' }, { redrill: true, rtMs: 900, plays: 6 });
    expect(bad.hardCap).toBe(false);
    expect(bad.redrill).toBe(true);
    expect(bad.confusedWith).toBe('ja-u01-w02');
  });

  it('keeps nearMiss only on correct answers and copies the item ids', () => {
    const o = stepOutcome(choice, { correct: false, nearMiss: true, given: 'x', expected: '물' }, { redrill: false, rtMs: null, plays: 0 });
    expect(o.nearMiss).toBe(false);
    expect(o.itemIds).not.toBe(choice.itemIds);
  });
});

describe('matchOutcomes', () => {
  it('produces one correct outcome per pair with its own key', () => {
    const os = matchOutcomes(
      match,
      [
        { id: 'a', left: 'みず', right: '물', mismatched: false },
        { id: 'b', left: 'ひ', right: '불', mismatched: true },
      ],
      false,
    );
    expect(os.map((o) => o.key)).toEqual(['gen:match:ja-u01#a', 'gen:match:ja-u01#b']);
    expect(os.map((o) => o.itemIds)).toEqual([['a'], ['b']]);
    expect(os.every((o) => o.correct)).toBe(true);
    expect(os.map((o) => o.hardCap)).toEqual([false, true]);
    expect(os.map((o) => o.mismatched)).toEqual([false, true]); // not right the first time
    for (const o of os) for (const f of FIELDS) expect(o).toHaveProperty(f);
  });
});
