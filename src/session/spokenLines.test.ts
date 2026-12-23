// What each kind of step can say (fetched ahead when a session opens).
import { describe, expect, it } from 'vitest';
import type { Dialogue, GrammarPoint, Item } from '../types/content';
import type { ChoiceStep, Step } from '../engine/types';
import { sessionLines, stepLines } from './spokenLines';

const base = { key: 'k', lang: 'ja' as const, itemIds: [], instruction: '' };
const hito = { id: 'ja-u90-k01', lang: 'ja', kind: 'kanji', text: '人', ttsText: 'ひと', meaning: '사람', examples: [{ text: 'あの{人|ひと}', translation: '저 사람' }, { text: '{人|ひと}が{多|おお}い', translation: '사람이 많다' }] } as unknown as Item;
const said = (s: Step) => stepLines(s).map((l) => (l.voice ? `${l.voice} ${l.text}` : l.text));
const listen = (rest: Partial<ChoiceStep>): ChoiceStep => ({
  ...base,
  kind: 'choice',
  mode: 'listen',
  prompt: '어디예요?',
  promptLang: 'ko',
  choices: [
    { text: '역', lang: 'ko' },
    { text: '집', lang: 'ko' },
  ],
  answer: 0,
  ...rest,
});

describe('stepLines', () => {
  it('intro card: the item as it is pronounced, and the example it shows', () => {
    expect(said({ ...base, kind: 'intro', item: hito, showKoPron: false })).toEqual(['ひと', 'あの人']);
    const small = { ...hito, kind: 'kana', text: 'っ', ttsText: undefined, examples: [] } as Item;
    expect(said({ ...base, kind: 'intro', item: small, showKoPron: false })).toEqual([]);
  });

  it('tip and story: every example, every line in its speaker’s voice', () => {
    const grammar = { id: 'g', title: '', explanation: '', examples: hito.examples } as unknown as GrammarPoint;
    expect(said({ ...base, kind: 'tip', grammar })).toEqual(['あの人', '人が多い']);
    const dialogue = {
      id: 'd',
      title: '',
      setting: '',
      speakers: { t: { name: '田中', gender: 'f' }, k: { name: 'キム' } },
      lines: [
        { speaker: 't', text: '{駅|えき}ですか。', translation: '' },
        { speaker: 'k', text: 'はい。', translation: '' },
      ],
      questions: [],
    } as unknown as Dialogue;
    expect(said({ ...base, kind: 'story', dialogue, showKoPron: false })).toEqual(['f1 駅ですか。', 'm1 はい。']);
  });

  it('a listening question: each line as in the exercise, one or two people', () => {
    expect(new Set(said(listen({ audio: ['{駅|えき}は？', 'あそこです。'], voices: ['m', 'f'] })))).toEqual(new Set(['m1 駅は？', 'f1 あそこです。']));
    expect(new Set(said(listen({ audio: ['{駅|えき}です。'] })))).toEqual(new Set(['駅です。']));
  });

  it('match and speaking cards say the ttsText of an item, never Korean', () => {
    const pairs = [
      { id: 'a', left: '人', leftLang: 'ja' as const, right: '사람', rightLang: 'ko' as const, say: 'ひと' },
      { id: 'b', left: '{山|やま}', leftLang: 'ja' as const, right: '산', rightLang: 'ko' as const },
    ];
    expect(said({ ...base, kind: 'match', pairs })).toEqual(['ひと', '山']);
    expect(said({ ...base, kind: 'speak', mode: 'recall', text: '人', say: 'ひと', translation: '사람' })).toEqual(['ひと']);
  });

  it('a session: the steps in order', () => {
    expect(sessionLines([listen({ audio: ['はい。'] }), { ...base, kind: 'speak', mode: 'shadow', text: 'いいえ。', translation: '아니요.' }]).map((l) => l.text)).toEqual(['はい。', 'はい。', 'いいえ。']);
  });
});
