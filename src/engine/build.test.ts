import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Item, KanaContent, UnitContent } from '../types/content';
import type { MistakeEntry } from '../types/state';
import { kanaItem } from '../lib/items';
import {
  blankOut,
  buildCheckpoint,
  buildDeck,
  buildKanaLesson,
  buildLesson,
  buildMistakes,
  buildReteach,
  buildReview,
  detectLang,
  fromExercise,
  isKanaWordKey,
  kanaListenStep,
  kanaReadStep,
  kanaSpellStep,
  kanaWordStepFor,
  MISTAKES_PER_SESSION,
  morae,
  orderTokens,
  pitfallStep,
  practiceKeyOf,
  practiceStep,
  practiceSteps,
  retryOf,
  splitMarkup,
  typeStep,
} from './build';
import { isGraded, type ChoiceStep, type Step } from './types';

const unit = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'docs/examples/units/ja-u00.json'), 'utf8')) as UnitContent;
const ctx = { koPron: true, speaking: true };

function checkChoices(steps: Step[]) {
  for (const s of steps) {
    if (s.kind !== 'choice') continue;
    expect(s.answer).toBeGreaterThanOrEqual(0);
    expect(s.answer).toBeLessThan(s.choices.length);
    const texts = s.choices.map((c) => c.text);
    expect(new Set(texts).size).toBe(texts.length);
  }
}

const en = (id: string, text: string, meaning: string, ex: string, tr: string, chunks?: string[]): Item => ({
  id, lang: 'en', kind: 'expression', text, meaning, examples: [{ text: ex, translation: tr, chunks }],
});
const enItems: Item[] = [
  en('en-c01-e01', 'circle back', '나중에 다시 논의하다', 'Let me circle back on this tomorrow.', '내일 이 건 다시 얘기해요.', ['Let me', 'circle back', 'on this', 'tomorrow.']),
  en('en-c01-e02', 'touch base', '잠깐 연락하다', "Let's touch base next week.", '다음 주에 잠깐 연락해요.'),
  en('en-c01-e03', 'heads-up', '미리 알림', 'Thanks for the heads-up.', '미리 알려줘서 고마워요.'),
  en('en-c01-e04', 'on the same page', '같은 생각인', 'Are we on the same page?', '우리 같은 생각이죠?'),
  en('en-c01-e05', 'remind sb of sth', '~에게 ~을 상기시키다', 'Remind me of the deadline.', '마감일 알려줘요.'),
];

describe('text helpers', () => {
  it('detects display language', () => {
    expect(detectLang("'물'은 일본어로?")).toBe('ko');
    expect(detectLang('{水|みず}をください。')).toBe('ja');
    expect(detectLang('Sounds good.')).toBe('en');
  });
  it('splits ruby markup only on group boundaries', () => {
    expect(splitMarkup('{日本|にほん}へ{行|い}く', 2, 3)).toEqual(['{日本|にほん}', 'へ', '{行|い}く']);
    expect(splitMarkup('{日本|にほん}', 1, 2)).toBeNull();
  });
  it('blanks items in examples', () => {
    const [w01, w02, e01] = unit.items;
    expect(blankOut('{水|みず}をください。', w01)).toEqual({ sentence: '___をください。', answer: '{水|みず}' });
    expect(blankOut('コーヒーを{一|ひと}つください。', w02)).toEqual({ sentence: '___を{一|ひと}つください。', answer: 'コーヒー' });
    expect(blankOut('これをください。', e01)).toEqual({ sentence: 'これ___。', answer: 'をください' });
    expect(blankOut('Let me circle back on this tomorrow.', enItems[0])?.sentence).toBe('Let me ___ on this tomorrow.');
    expect(blankOut('Circle back later.', enItems[0])?.answer).toBe('Circle back');
    expect(blankOut('Remind me of the deadline.', enItems[4])).toBeNull();
    expect(blankOut('I actually like it.', { ...enItems[0], text: 'act' })).toBeNull();
  });
  it('makes typing steps with hints', () => {
    const t = typeStep(enItems[0])!;
    expect(t.sentence).toBe('Let me ___ on this tomorrow.');
    expect(t.hint).toBe('c_____ b___');
    expect(typeStep({ ...enItems[4], examples: [] })).toBeNull();
  });
});

describe('lesson builder', () => {
  it('builds a vocabulary lesson', () => {
    const s = buildLesson(unit, 'ja-u00-l1', ctx);
    expect(s.type).toBe('lesson');
    expect(s.newItemIds).toEqual(['ja-u00-w01', 'ja-u00-w02']);
    expect(s.steps[0].kind).toBe('intro');
    expect(s.steps.filter(isGraded).length).toBeLessThanOrEqual(15);
    expect(s.steps.some((x) => x.key === 'auth:ja-u00-x01')).toBe(true);
    checkChoices(s.steps);
  });
  it('puts grammar tips first and includes authored exercises', () => {
    const s = buildLesson(unit, 'ja-u00-l2', ctx);
    expect(s.steps[0].kind).toBe('tip');
    const keys = s.steps.map((x) => x.key);
    expect(keys).toContain('auth:ja-u00-x02');
    expect(keys).toContain('auth:ja-u00-x03');
    checkChoices(s.steps);
  });
  it('builds a story lesson', () => {
    const s = buildLesson(unit, 'ja-u00-l3', ctx);
    expect(s.type).toBe('story');
    expect(s.steps[0].kind).toBe('story');
    expect(s.steps.filter(isGraded).length).toBe(2);
  });
});

describe('new step types', () => {
  it('splits kana into morae and spells with tiles', () => {
    expect(morae('きょうしゃ')).toEqual(['きょ', 'う', 'しゃ']);
    const st = kanaSpellStep({ id: 'w', text: 'あおい', meaning: '파랗다' }, ['あ', 'い', 'う', 'え', 'お', 'か'])!;
    expect(st.answers[0]).toEqual(['あ', 'お', 'い']);
    expect(st.bank.length).toBeGreaterThan(3);
  });
  it('builds pitfall steps from avoid pairs', () => {
    const it0 = { ...enItems[0], avoid: [{ wrong: 'Let me circle back this.', right: 'Let me circle back on this.', why: 'on이 필요해요.' }] };
    const st = pitfallStep(it0)!;
    expect(st.choices[st.answer].text).toBe('Let me circle back on this.');
  });
  it('rebuilds token order for pasted practice items', () => {
    expect(orderTokens(['ください', 'を', '{水|みず}'], '水をください', 'ja')).toEqual(['{水|みず}', 'を', 'ください']);
    expect(orderTokens(['on', 'circle back', 'this', 'Let me'], 'Let me circle back on this', 'en')).toEqual(['Let me', 'circle back', 'on', 'this']);
  });
  it('converts Claude practice packs', () => {
    const steps = practiceSteps({ unitId: 'en-c01', lang: 'en', addedAt: 1, items: [
      { id: 'a1', type: 'mcq', question: 'Pick one', choices: ['a', 'b', 'c', 'd'], answer: 2 },
      { id: 'a2', type: 'cloze', sentence: 'Let me ___ on this.', answer: 'circle back', accept: [] },
      { id: 'a3', type: 'order', tokens: ['this', 'Let me', 'check'], answer: 'Let me check this' },
      { id: 'a4', type: 'translate', source_ko: '다시 얘기해요.', answer: "Let's circle back.", accept: [] },
    ] });
    expect(steps.map((x) => x.kind)).toEqual(['choice', 'type', 'build', 'type']);
  });
});

describe('authored exercises', () => {
  it('converts order (★) questions', () => {
    const st = fromExercise(
      { id: 'ja-cp01-q01', type: 'order', before: 'わたしは', after: 'です。', pieces: ['にほん', 'の', 'がくせい', 'さん'], star: 2 },
      'ja',
    ) as ChoiceStep;
    expect(st.choices[st.answer].text).toBe('がくせい');
    expect(st.prompt).toContain('★');
  });
  it('reshuffles retries without losing the answer', () => {
    const st = fromExercise(unit.exercises[0], 'ja') as ChoiceStep;
    const r = retryOf(st) as ChoiceStep;
    expect(r.choices[r.answer].text).toBe(st.choices[st.answer].text);
  });
});

describe('kana, review, deck, mistakes, checkpoint', () => {
  const kana: KanaContent = {
    chars: ['あ:a:아:あ', 'い:i:이:あ', 'う:u:우:あ', 'え:e:에:あ', 'お:o:오:あ', 'か:ka:카:か', 'き:ki:키:か'].map((x) => {
      const [char, romaji, koPron, row] = x.split(':');
      return { char, romaji, koPron, row: `${row}행`, script: 'hiragana' as const, group: 'basic' as const };
    }),
    lessons: [
      { id: 'kana-h01', script: 'hiragana', title: 'あ행', chars: ['あ', 'い', 'う', 'え', 'お'], words: [
        { text: 'あい', meaning: '사랑', koPron: '아이' }, { text: 'うえ', meaning: '위', koPron: '우에' },
        { text: 'いえ', meaning: '집', koPron: '이에' }, { text: 'あお', meaning: '파랑', koPron: '아오' }] },
      { id: 'kana-h02', script: 'hiragana', title: 'か행', chars: ['か', 'き'], words: [] },
    ],
    pitfalls: [],
  };
  it('builds kana lessons', () => {
    const s = buildKanaLesson(kana, 'kana-h01');
    expect(s.newItemIds).toEqual(['kana-あ', 'kana-い', 'kana-う', 'kana-え', 'kana-お']);
    expect(s.steps.filter((x) => x.kind === 'intro')).toHaveLength(5);
    checkChoices(s.steps);
    const s2 = buildKanaLesson(kana, 'kana-h02');
    checkChoices(s2.steps);
  });
  it('builds reviews, deck sessions and mistake reviews', () => {
    const r = buildReview(enItems.map((item) => ({ item })), ctx, { lang: 'en', title: '복습' });
    expect(r.steps.length).toBe(5);
    expect(r.reviewItemIds).toHaveLength(5);
    checkChoices(r.steps);
    const d = buildDeck({ id: 'en-t01', title: '채용', theme: 'Hiring', items: enItems }, enItems.slice(0, 2), [{ item: enItems[2] }], ctx);
    expect(d.steps.filter((x) => x.kind === 'intro')).toHaveLength(2);
    expect(d.newItemIds).toEqual(['en-c01-e01', 'en-c01-e02']);
    const t = buildDeck({ id: 'en-t01', title: '채용', theme: 'Hiring', items: enItems }, enItems.slice(0, 1), [], { ...ctx, speaking: false });
    expect(t.steps[1].kind === 'choice' && t.steps[1].mode).toBe('listen');
    const m = buildMistakes(
      [{ key: 'gen:reverse:en-c01-e01', itemId: 'en-c01-e01', lang: 'en', prompt: '', given: '', expected: '', at: 1 }],
      (e) => ({ item: enItems.find((i) => i.id === e.itemId) }),
      { ...ctx, pool: enItems },
    );
    expect(m.steps[0].key).toBe('gen:reverse:en-c01-e01');
  });
  it('re-asks kana-lesson words from their keys', () => {
    expect(isKanaWordKey('gen:kana-word:kana-h01-word2')).toBe(true);
    expect(isKanaWordKey('gen:kana-spell:kana-h01-word4')).toBe(true);
    expect(isKanaWordKey('gen:kana-read:kana-あ')).toBe(false);
    const read = kanaWordStepFor('gen:kana-word:kana-h01-word2', kana) as ChoiceStep;
    expect(read.key).toBe('gen:kana-word:kana-h01-word2');
    expect(read.prompt).toBe('うえ');
    expect(read.choices[read.answer].text).toBe('우에');
    const listen = kanaWordStepFor('gen:kana-word-listen:kana-h01-word1', kana) as ChoiceStep;
    expect(listen.choices[listen.answer].text).toBe('あい');
    const spell = kanaWordStepFor('gen:kana-spell:kana-h01-word3', kana)!;
    expect(spell.kind === 'build' && spell.answers[0]).toEqual(['い', 'え']);
    expect(kanaWordStepFor('gen:kana-word:kana-h01-word9', kana)).toBeNull();
    expect(kanaWordStepFor('gen:kana-word:kana-h99-word1', kana)).toBeNull();
  });
  it('keeps romaji out of kana feedback', () => {
    const a = kana.chars[0];
    for (const st of [kanaReadStep(a, kana.chars), kanaListenStep(a, kana.chars)]) {
      expect(st?.explanation).toContain('아');
      expect(st?.explanation).not.toMatch(/[a-z]/);
    }
  });
  it('skips mistakes that cannot be asked again without using a slot', () => {
    const at = (i: number): MistakeEntry => ({ key: `practice:en-c01:gone${i}`, lang: 'en', prompt: '', given: '', expected: '', at: 100 + i });
    const entries: MistakeEntry[] = [
      { key: 'gen:reverse:en-c01-e01', itemId: 'en-c01-e01', lang: 'en', prompt: '', given: '', expected: '', at: 1 },
      { key: 'gen:kana-word:kana-h01-word1', lang: 'ja', prompt: '', given: '', expected: '', at: 2 },
      ...Array.from({ length: MISTAKES_PER_SESSION + 2 }, (_, i) => at(i)), // newest: their pack was deleted
    ];
    const m = buildMistakes(
      entries,
      (e) => {
        if (e.itemId) return { item: enItems.find((i) => i.id === e.itemId) };
        if (isKanaWordKey(e.key)) return { step: kanaWordStepFor(e.key, kana) ?? undefined };
        return {};
      },
      { ...ctx, pool: enItems },
    );
    expect(m.steps.map((x) => x.key)).toEqual(['gen:kana-word:kana-h01-word1', 'gen:reverse:en-c01-e01']);
    expect(m.lang).toBe('ja');
  });
  it('caps a mistakes session', () => {
    const entries: MistakeEntry[] = Array.from({ length: MISTAKES_PER_SESSION + 3 }, (_, i) => ({
      key: `gen:kana-word:kana-h01-word${(i % 4) + 1}#${i}`, lang: 'ja', prompt: '', given: '', expected: '', at: i,
    }));
    const m = buildMistakes(entries, () => ({ step: kanaWordStepFor('gen:kana-word:kana-h01-word1', kana) ?? undefined }), ctx);
    expect(m.steps).toHaveLength(MISTAKES_PER_SESSION);
    expect(new Set(m.steps.map((x) => x.key)).size).toBe(MISTAKES_PER_SESSION); // each keeps its mistake key
  });
  it('re-teaches kana by sound, not with meaning steps', () => {
    const entries = kana.chars.slice(0, 2).map((c) => ({ item: kanaItem(c), kana: c }));
    const r = buildReteach(entries, { ...ctx, pool: [] }, { allKana: kana.chars });
    expect(r.steps.map((x) => (x.kind === 'choice' ? x.mode : x.kind))).toEqual(['intro', 'kana-read', 'intro', 'kana-read', expect.any(String), expect.any(String)]);
    expect(r.steps.slice(4).every((x) => x.kind === 'choice' && x.mode === 'kana-listen')).toBe(true);
    expect(r.reviewItemIds).toEqual(['kana-あ', 'kana-い']);
  });
  it('rebuilds one practice item from its key', () => {
    expect(practiceKeyOf('practice:en-c01:a2')).toEqual({ unitId: 'en-c01', itemId: 'a2' });
    expect(practiceKeyOf('auth:en-c01-x1')).toBeNull();
    const pack = { unitId: 'ja-u00', lang: 'ja' as const, addedAt: 1, items: [
      { id: 'c1', type: 'cloze' as const, sentence: '{水|みず}___ください', answer: 'を' },
      { id: 'c2', type: 'cloze' as const, sentence: 'わたし___がくせいです', answer: 'は' },
    ] };
    const st = practiceStep(pack, pack.items[0]) as ChoiceStep;
    expect(st.key).toBe('practice:ja-u00:c1');
    expect(st.choices[st.answer].text).toBe('を');
    expect(practiceStep({ ...pack, items: [pack.items[0]] }, pack.items[0])).toBeNull(); // no distractors
  });
  it('builds checkpoints without retries', () => {
    const c = buildCheckpoint({
      id: 'ja-cp01', title: 'N5 체크포인트 1', level: 'N5', afterUnit: 'ja-u03', scope: '', passScore: 70,
      sections: [{ title: '어휘', kind: 'vocab', instructions: '알맞은 것을 고르세요', questions: unit.exercises.slice(0, 2) }],
    });
    expect(c.retryWrong).toBe(false);
    expect(c.steps).toHaveLength(2);
    expect(c.steps[0].section).toBe('어휘');
  });
});
