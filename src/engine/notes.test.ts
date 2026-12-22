// Choice notes (the meaning of every choice once answered) and tap-to-gloss keys on generated steps.
import { describe, expect, it } from 'vitest';
import type { Exercise, Item, KanaChar } from '../types/content';
import type { PracticePack } from '../types/state';
import { parsePractice } from '../ai/practice';
import {
  buildMistakes,
  fillStep,
  fromExercise,
  kanaListenStep,
  kanaReadStep,
  kanaWordListenStep,
  kanaWordReadStep,
  kanjiReadStep,
  listenMeaningStep,
  listenStep,
  meaningStep,
  pitfallStep,
  practiceStep,
  retryOf,
  reverseStep,
  typeStep,
} from './build';
import type { ChoiceStep, Step } from './types';

const en = (n: number, text: string, meaning: string, ex: string): Item => ({
  id: `en-t99-w0${n}`,
  lang: 'en',
  kind: 'word',
  text,
  meaning,
  examples: [{ text: ex, translation: `${meaning} 예문` }],
});
const words: Item[] = [
  en(1, 'exceed', '넘어서다, 초과하다', 'Sales may exceed our forecast this quarter.'),
  en(2, 'allocate', '배분하다', 'We need to allocate more time to testing.'),
  en(3, 'postpone', '미루다, 연기하다', 'They had to postpone the launch until May.'),
  en(4, 'verify', '확인하다, 검증하다', 'Please verify the figures before Friday.'),
  en(5, 'submit', '제출하다', 'Submit the report by noon.'),
];
const byId = new Map(words.map((w) => [w.id, w]));

/** Every choice of a step built many times (random distractors and order). */
function many(make: () => Step | null, n = 25): ChoiceStep[] {
  const out: ChoiceStep[] = [];
  for (let i = 0; i < n; i++) {
    const s = make();
    expect(s?.kind).toBe('choice');
    out.push(s as ChoiceStep);
  }
  return out;
}

describe('generated choices carry the other side of their item', () => {
  it('meaning choices show the word, word choices show the meaning', () => {
    for (const s of many(() => meaningStep(words[0], words))) {
      for (const c of s.choices) {
        const it = byId.get(c.itemId!)!;
        expect(c.text).toBe(it.meaning);
        expect(c).toMatchObject({ note: it.text, noteLang: 'en' });
      }
    }
    for (const make of [() => reverseStep(words[1], words), () => listenStep(words[2], words)])
      for (const s of many(make))
        for (const c of s.choices) expect(c).toMatchObject({ text: byId.get(c.itemId!)!.text, note: byId.get(c.itemId!)!.meaning, noteLang: 'ko' });
    for (const s of many(() => listenMeaningStep(words[3], words)))
      for (const c of s.choices) expect(c).toMatchObject({ text: byId.get(c.itemId!)!.meaning, note: byId.get(c.itemId!)!.text, noteLang: 'en' });
  });

  it('fill-in choices show their meaning and the step keeps the example as its gloss key', () => {
    for (const s of many(() => fillStep(words[0], words))) {
      expect(s.sentence).toBe('Sales may ___ our forecast this quarter.');
      expect(s.glossKey).toBe('Sales may exceed our forecast this quarter.');
      expect(s.choices[s.answer]).toMatchObject({ text: 'exceed', itemId: 'en-t99-w01', note: '넘어서다, 초과하다', noteLang: 'ko' });
      for (const c of s.choices) expect(c.note).toBe(byId.get(c.itemId!)!.meaning);
    }
    const t = typeStep(words[2]);
    expect(t).toMatchObject({ sentence: 'They had to ___ the launch until May.', glossKey: 'They had to postpone the launch until May.' });
  });

  it('keeps every note with its choice when a wrong answer is asked again', () => {
    for (const s of many(() => reverseStep(words[4], words))) {
      const r = retryOf(s) as ChoiceStep;
      expect(r.choices[r.answer]).toEqual(s.choices[s.answer]);
      for (const c of r.choices) expect(c.note).toBe(byId.get(c.itemId!)!.meaning);
    }
  });

  it('gives pitfall pairs the Korean lines of the content, and none without them', () => {
    const pair = { wrong: 'It exceeded to 10%.', right: 'It exceeded 10%.', why: '타동사' };
    const bare = pitfallStep({ ...words[0], avoid: [pair] }) as ChoiceStep;
    expect(bare.choices.every((c) => c.note === undefined && c.noteLang === undefined)).toBe(true);
    for (let n = 0; n < 20; n++) {
      const s = pitfallStep({ ...words[0], avoid: [{ ...pair, rightKo: ' 10%를 넘었다. ', wrongKo: '10%까지 넘었다 (exceed 뒤에 to를 붙인 틀린 문장)' }] }) as ChoiceStep;
      expect(s.choices[s.answer].text).toBe('It exceeded 10%.');
      expect(Object.fromEntries(s.choices.map((c) => [c.text, [c.note, c.noteLang]]))).toEqual({
        'It exceeded 10%.': ['10%를 넘었다.', 'ko'],
        'It exceeded to 10%.': ['10%까지 넘었다 (exceed 뒤에 to를 붙인 틀린 문장)', 'ko'],
      });
      const r = retryOf(s) as ChoiceStep;
      expect(r.choices.find((c) => c.text === 'It exceeded to 10%.')?.note).toBe('10%까지 넘었다 (exceed 뒤에 to를 붙인 틀린 문장)');
    }
    // only one side given: the other stays without a line
    const half = pitfallStep({ ...words[0], avoid: [{ ...pair, rightKo: '10%를 넘었다.', wrongKo: '  ' }] }) as ChoiceStep;
    expect(half.choices.find((c) => c.text === pair.wrong)?.note).toBeUndefined();
    expect(half.choices.find((c) => c.text === pair.right)?.note).toBe('10%를 넘었다.');
  });
});

describe('Japanese counterparts', () => {
  const chars: KanaChar[] = ['し:shi:시:さ행', 'ち:chi:치:た행', 'す:su:스:さ행', 'ひ:hi:히:は행', 'つ:tsu:츠:た행', 'き:ki:키:か행'].map((x) => {
    const [char, romaji, koPron, row] = x.split(':');
    return { char, romaji, koPron, row, script: 'hiragana', group: 'basic' };
  });
  const sound = new Map(chars.map((c) => [c.char, c.koPron]));
  const kanaOf = new Map(chars.map((c) => [c.koPron, c.char]));

  it('sounds show their kana and kana show their sound — without becoming confusion pairs', () => {
    for (const s of many(() => kanaReadStep(chars[0], chars))) {
      for (const c of s.choices) expect(c).toMatchObject({ lang: 'ko', note: kanaOf.get(c.text), noteLang: 'ja' });
      expect(s.choices.every((c) => c.itemId === undefined)).toBe(true);
    }
    for (const s of many(() => kanaListenStep(chars[1], chars))) {
      for (const c of s.choices) expect(c).toMatchObject({ lang: 'ja', note: sound.get(c.text), noteLang: 'ko' });
      expect(s.choices.every((c) => c.itemId === undefined)).toBe(true);
    }
  });

  it('kana-lesson words: readings show the word, heard words show the meaning', () => {
    const lesson: Item[] = [
      ['すし', '초밥', '스시'],
      ['さけ', '술', '사케'],
      ['いぬ', '개', '이누'],
      ['ねこ', '고양이', '네코'],
    ].map(([text, meaning, koPron], i) => ({ id: `kana-h01-word${i + 1}`, lang: 'ja', kind: 'word', text, meaning, koPron, reading: text, examples: [] }));
    const of = (f: (i: Item) => string | undefined) => new Map(lesson.map((w) => [f(w), w]));
    const byPron = of((w) => w.koPron);
    const byText = of((w) => w.text);
    for (const s of many(() => kanaWordReadStep(lesson[0], lesson)))
      for (const c of s.choices) expect(c).toMatchObject({ note: byPron.get(c.text)!.text, noteLang: 'ja', itemId: undefined });
    for (const s of many(() => kanaWordListenStep(lesson[1], lesson)))
      for (const c of s.choices) expect(c).toMatchObject({ note: byText.get(c.text)!.meaning, noteLang: 'ko', itemId: undefined });
  });

  it('meanings show the word with its ruby markup, readings show the kanji word', () => {
    const ja = (n: number, text: string, reading: string, meaning: string): Item => ({ id: `ja-u99-w0${n}`, lang: 'ja', kind: 'word', text, reading, meaning, examples: [] });
    const pool = [ja(1, '{水|みず}', 'みず', '물'), ja(2, '{店|みせ}', 'みせ', '가게'), ja(3, '{山|やま}', 'やま', '산'), ja(4, '{川|かわ}', 'かわ', '강')];
    const jaById = new Map(pool.map((p) => [p.id, p]));
    for (const s of many(() => meaningStep(pool[0], pool))) for (const c of s.choices) expect(c).toMatchObject({ note: jaById.get(c.itemId!)!.text, noteLang: 'ja' });
    expect(meaningStep(pool[0], pool)!.choices.find((c) => c.itemId === 'ja-u99-w01')?.note).toBe('{水|みず}');
    for (const s of many(() => kanjiReadStep(pool[1], pool))) {
      for (const c of s.choices) {
        const it = jaById.get(c.itemId!)!;
        expect(c.text).toBe(it.reading);
        expect(c).toMatchObject({ note: `${it.text.replace(/\{([^|]+)\|[^}]+\}/, '$1')} · ${it.meaning}`, noteLang: 'ja' });
      }
    }
    // Japanese fill-ins have no tap-to-gloss
    const jaFill = fillStep({ ...pool[0], examples: [{ text: '{水|みず}をください。', translation: '물 주세요.' }] }, pool);
    expect(jaFill?.kind === 'choice' && jaFill.glossKey).toBeFalsy();
  });
});

describe('authored choices', () => {
  const fill: Exercise = {
    id: 'en-t99-x01',
    type: 'fill',
    sentence: 'The renovation will cost ___ $2 million.',
    choices: ['approximately', 'approximate', 'approximation', 'approximated'],
    answer: 0,
    choicesKo: ['(부) 약, 대략', '(형) 대략의', '(명) 근사치', ''],
  };
  const ko = new Map(fill.choices.map((c, i) => [c, fill.choicesKo![i]]));

  it('pair choicesKo with their choices through every shuffle', () => {
    for (let n = 0; n < 30; n++) {
      const s = fromExercise(fill, 'en') as ChoiceStep;
      expect(s.choices[s.answer].text).toBe('approximately');
      for (const c of s.choices) {
        if (ko.get(c.text)) expect(c).toMatchObject({ note: ko.get(c.text), noteLang: 'ko' });
        else expect(c.note).toBeUndefined(); // "" = no note
      }
      const r = retryOf(s) as ChoiceStep;
      for (const c of r.choices) expect(c.note ?? '').toBe(ko.get(c.text));
    }
  });

  it('carry notes on mcq, respond, fix and listen exercises and in dialogue questions', () => {
    const base = { choices: ['Sounds good.', 'No way.'], answer: 0, choicesKo: ['좋아요.', '말도 안 돼요.'] };
    const list: Exercise[] = [
      { id: 'a', type: 'mcq', prompt: 'Pick one', ...base },
      { id: 'b', type: 'respond', situation: '상황', line: 'Lunch?', ...base },
      { id: 'c', type: 'fix', prompt: '자연스러운 것은?', ...base },
      { id: 'd', type: 'listen', audio: ['Lunch at noon?'], question: '대답은?', ...base },
    ];
    for (const ex of list) {
      const s = fromExercise(ex, 'en', { mode: 'story' }) as ChoiceStep;
      expect(Object.fromEntries(s.choices.map((c) => [c.text, c.note]))).toEqual({ 'Sounds good.': '좋아요.', 'No way.': '말도 안 돼요.' });
    }
  });

  it('ignore notes that cannot be paired, and add none without choicesKo', () => {
    const s = fromExercise({ ...fill, choicesKo: ['하나', '둘'] }, 'en') as ChoiceStep;
    expect(s.choices.every((c) => c.note === undefined)).toBe(true);
    const plain = fromExercise({ ...fill, choicesKo: undefined }, 'en') as ChoiceStep;
    expect(plain.choices.every((c) => c.note === undefined && c.noteLang === undefined)).toBe(true);
  });
});

describe('practice packs', () => {
  const text = (items: unknown[]) => JSON.stringify({ schema: 'langmaster.practice.v1', lang: 'en', unit_id: 'en-c01', items });
  const mcq = { id: 'en-c01-ai01', type: 'mcq', question: 'Which fits?', choices: ['circle back', 'touch base', 'heads-up'], answer: 0, explain_ko: '설명' };

  it('pass choices_ko through as notes', () => {
    const r = parsePractice(text([{ ...mcq, choices_ko: ['다시 논의하다', '잠깐 연락하다', '미리 알림'] }]), 'en-c01');
    expect(r.errors).toEqual([]);
    const pack = r.pack as PracticePack;
    const s = practiceStep(pack, pack.items[0]) as ChoiceStep;
    expect(Object.fromEntries(s.choices.map((c) => [c.text, c.note]))).toEqual({ 'circle back': '다시 논의하다', 'touch base': '잠깐 연락하다', 'heads-up': '미리 알림' });
  });

  it('drop choices_ko that do not pair up, with a warning', () => {
    const r = parsePractice(text([{ ...mcq, choices_ko: ['다시 논의하다'] }]), 'en-c01');
    expect(r.pack?.items[0].choices_ko).toBeUndefined();
    expect(r.warnings.join('\n')).toMatch(/choices_ko는 choices와 개수가 같은/);
  });
});

describe('mistake re-drills', () => {
  it('rebuild listening-sentence steps whose translations show their sentence', () => {
    const s = buildMistakes(
      [{ key: 'gen:listen-sentence:en-t99-w01', itemId: 'en-t99-w01', lang: 'en', prompt: 'p', given: 'g', expected: 'e', at: 1 }],
      () => ({ item: words[0] }),
      { koPron: false, speaking: false, pool: words },
    ).steps[0] as ChoiceStep;
    const sentenceOf = new Map(words.map((w) => [w.examples[0].translation, w.examples[0].text]));
    expect(s.mode).toBe('listen');
    for (const c of s.choices) expect(c).toMatchObject({ lang: 'ko', note: sentenceOf.get(c.text), noteLang: 'en' });
  });
});
