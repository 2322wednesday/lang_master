// The spoken form of a text, the keys recorded clips are filed under, and who says which dialogue line.
import { describe, expect, it } from 'vitest';
import type { Dialogue } from '../types/content';
import { clipText, dialogueLines, dialogueVoices, glossSpeech, itemSpeech, lineKey, listenVoice, spokenText, usualVoice } from './spoken';

describe('spokenText', () => {
  it.each([
    ['ja', '{水|みず}を{飲|の}みます。', '水を飲みます。'],
    ['ja', '〜てください', 'てください'],
    ['ja', '{何|なん}（なに）', '何'],
    ['en', 'take sth into account', 'take something into account'],
    ['en', 'remind sb of sth', 'remind someone of something'],
    ['en', 'look forward to (doing)', 'look forward to'],
    ['en', 'and/or', 'and or or'],
    ['en', '  Two   spaces. ', 'Two spaces.'],
  ] as const)('%s %s → %s', (lang, text, said) => {
    expect(spokenText(text, lang)).toBe(said);
    expect(spokenText(said, lang)).toBe(said); // texts go through it more than once
  });

  it('writes accents and voiced kana in one way', () => {
    expect(spokenText('cafe\u0301', 'en')).toBe('café');
    expect(spokenText('か\u3099', 'ja')).toBe('が');
  });

  it('an item is said as its ttsText when it has one', () => {
    expect(itemSpeech({ lang: 'ja', text: '人', ttsText: 'ひと' })).toBe('ひと');
    expect(itemSpeech({ lang: 'ja', text: '{水|みず}' })).toBe('水');
  });

  it('a gloss is said as its dictionary form, without the marks', () => {
    expect(glossSpeech({ text: 'took … into account', ko: '', base: 'take sth into account' })).toBe('take something into account');
    expect(glossSpeech({ text: 'put … off', ko: '' })).toBe('put off');
    expect(glossSpeech({ text: 'keep', ko: '', base: 'keep ~ing' })).toBe('keep');
  });
});

describe('lineKey', () => {
  it('never changes: recordings are filed under these names', () => {
    expect(lineKey('en', 'Fair enough.')).toBe('1jrvbvqzfyi');
    expect(lineKey('en', 'Fair enough?')).toBe('1ai87qb0n12');
    expect(lineKey('en', 'Sounds good.', 'f1')).toBe('2gr9d9yxxw');
    expect(lineKey('ja', 'あ')).toBe('2drqhom0toh');
    expect(lineKey('ja', '{水|みず}をください。', 'm1')).toBe('1n2gyz2m4qv');
    expect(lineKey('ja', 'ファ')).toBe('1z9brybt48q');
  });

  it('the last full stop makes no difference, a question or an exclamation does', () => {
    expect(lineKey('en', 'Fair enough')).toBe(lineKey('en', 'Fair enough.'));
    expect(lineKey('ja', 'はい')).toBe(lineKey('ja', 'はい。'));
    expect(new Set(['Really', 'Really?', 'Really!'].map((t) => lineKey('en', t))).size).toBe(3);
    expect(clipText('en', 'Wait...')).toBe('Wait..'); // one is dropped, not all: still not the same as "Wait"
  });

  it('one kana is one sound in both scripts; words keep their spelling', () => {
    for (const [a, b] of [['ア', 'あ'], ['シャ', 'しゃ'], ['ファ', 'ふぁ'], ['ヴ', 'ゔ']]) expect(lineKey('ja', a)).toBe(lineKey('ja', b));
    expect(lineKey('ja', 'アイス')).not.toBe(lineKey('ja', 'あいす'));
    expect(lineKey('ja', 'コーヒー')).not.toBe(lineKey('ja', 'こーひー'));
  });

  it('language and voice make another line', () => {
    expect(new Set([lineKey('en', 'a'), lineKey('ja', 'a'), lineKey('en', 'a', 'f1'), lineKey('en', 'a', 'm1')]).size).toBe(4);
  });

  it('a text keeps its usual voice', () => {
    expect(usualVoice('en', 'Fair enough')).toBe(usualVoice('en', 'Fair enough.'));
    expect(['f1', 'm1']).toContain(usualVoice('ja', 'はい'));
  });

  it('one voice reads the kana chart', () => {
    for (const t of ['あ', 'ア', 'ん', 'を', 'きゃ', 'ファ', 'ああ', 'えい']) expect(usualVoice('ja', t)).toBe('f1');
    expect(new Set(['あい', 'いえ', 'えき', 'ここ', 'かさ'].map((t) => usualVoice('ja', t))).size).toBe(2); // words keep both
  });
});

describe('dialogueVoices', () => {
  type Speakers = Record<string, 'f' | 'm' | null>;
  const dialogue = (speakers: Speakers, order: string) =>
    ({
      speakers: Object.fromEntries(Object.entries(speakers).map(([k, g]) => [k, { name: k, ...(g ? { gender: g } : {}) }])),
      lines: order.split(' ').map((speaker) => ({ speaker, text: `${speaker} speaks.`, translation: '' })),
    }) as unknown as Dialogue;

  it.each<[string, Speakers, string, Record<string, string>]>([
    ['the learner and a woman', { amy: 'f', me: null }, 'amy me amy', { amy: 'f1', me: 'm1' }],
    ['the learner speaks first', { me: null, amy: 'f' }, 'me amy me', { me: 'm1', amy: 'f1' }],
    ['the learner and a man', { me: null, jake: 'm' }, 'me jake', { me: 'f1', jake: 'm1' }],
    ['a woman and a man', { a: 'f', b: 'm' }, 'b a', { a: 'f1', b: 'm1' }],
    ['two women', { a: 'f', b: 'f' }, 'a b', { a: 'f1', b: 'f2' }],
    ['two men, in the order they speak', { a: 'm', b: 'm' }, 'b a', { b: 'm1', a: 'm2' }],
    ['three: a man, a woman, the learner', { me: null, mark: 'm', sarah: 'f' }, 'me mark sarah', { mark: 'm1', sarah: 'f1', me: 'f2' }],
    ['three: a woman, a man, the learner', { prof: 'f', dan: 'm', me: null }, 'prof dan me', { prof: 'f1', dan: 'm1', me: 'm2' }],
    ['three: two women and the learner', { a: 'f', b: 'f', me: null }, 'a me b', { a: 'f1', b: 'f2', me: 'm1' }],
    ['nobody has a gender', { a: null, b: null, c: null }, 'c a b', { c: 'f1', a: 'm1', b: 'f2' }],
    ['more people than voices', { a: 'f', b: 'f', c: 'f' }, 'a b c', { a: 'f1', b: 'f2', c: 'f1' }],
  ])('%s', (_, speakers, order, voices) => {
    expect(dialogueVoices(dialogue(speakers, order))).toEqual(voices);
  });

  it('everybody in a dialogue of up to four sounds different', () => {
    const g = ['f', 'm', null] as const;
    for (const a of g) for (const b of g) for (const c of g) {
      if ([a, b, c].filter((x) => x === 'f').length > 2 || [a, b, c].filter((x) => x === 'm').length > 2) continue;
      const v = Object.values(dialogueVoices(dialogue({ a, b, c }, 'a b c a')));
      expect(new Set(v).size, `${a} ${b} ${c}`).toBe(3);
    }
  });

  it('gives the lines with their voices', () => {
    expect(dialogueLines(dialogue({ amy: 'f', me: null }, 'amy me'), 'en')).toEqual([
      { text: 'amy speaks.', voice: 'f1' },
      { text: 'me speaks.', voice: 'm1' },
    ]);
  });

  it('a listening exercise names the main voices only', () => {
    expect([listenVoice('f'), listenVoice('m'), listenVoice(undefined)]).toEqual(['f1', 'm1', undefined]);
  });
});
