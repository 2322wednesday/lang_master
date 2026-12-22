// 오답 다시 풀기 and Claude practice sessions: every kind of mistake key resolves to a step that keeps
// the key (so a right answer clears it), and practice items shared by several packs play once.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { KanaContent } from '../types/content';
import type { MistakeEntry, PracticeItemV1 } from '../types/state';

const content = vi.hoisted(() => ({ bundled: null as { items: PracticeItemV1[] } | null, bundledFails: false }));

vi.mock('../lib/content', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/content')>();
  const kana: KanaContent = {
    chars: [
      'あ:a:아:あ', 'い:i:이:あ', 'う:u:우:あ', 'え:e:에:あ', 'お:o:오:あ',
      'か:ka:카:か', 'き:ki:키:か', 'く:ku:쿠:か', 'け:ke:케:か', 'こ:ko:코:か',
      'さ:sa:사:さ', 'し:shi:시:さ', 'す:su:스:さ', 'せ:se:세:さ', 'そ:so:소:さ',
    ].map((x) => {
      const [char, romaji, koPron, row] = x.split(':');
      return { char, romaji, koPron, row: `${row}행`, script: 'hiragana' as const, group: 'basic' as const };
    }),
    lessons: [
      {
        id: 'kana-h01',
        script: 'hiragana',
        title: 'あ행',
        chars: ['あ', 'い', 'う', 'え', 'お'],
        words: [
          { text: 'あい', meaning: '사랑', koPron: '아이' },
          { text: 'うえ', meaning: '위', koPron: '우에' },
          { text: 'いえ', meaning: '집', koPron: '이에' },
          { text: 'あお', meaning: '파랑', koPron: '아오' },
        ],
      },
      // 10 new characters: played in two parts (か행, さ행)
      {
        id: 'kana-h02',
        script: 'hiragana',
        title: 'か행·さ행',
        chars: ['か', 'き', 'く', 'け', 'こ', 'さ', 'し', 'す', 'せ', 'そ'],
        words: [
          { text: 'かお', meaning: '얼굴', koPron: '카오' },
          { text: 'いけ', meaning: '연못', koPron: '이케' },
          { text: 'あさ', meaning: '아침', koPron: '아사' },
          { text: 'すし', meaning: '초밥', koPron: '스시' },
        ],
        notes: '**か행**은 단어 첫머리에서 약하게 내요.',
      },
    ],
    pitfalls: [],
  };
  return {
    ...real,
    loadKana: () => Promise.resolve(kana),
    loadItems: async (ids: string[]) => {
      const out = new Map();
      for (const id of ids) {
        const c = kana.chars.find((k) => `${real.KANA_PREFIX}${k.char}` === id);
        if (c) out.set(id, real.kanaItem(c));
      }
      return out;
    },
    loadBundledPractice: () => (content.bundledFails ? Promise.reject(new Error('offline')) : Promise.resolve(content.bundled)),
  };
});

import { initialState, useStore } from '../state/store';
import { prepareKana, prepareMistakes, preparePractice } from './prepare';

const UNIT = 'en-c01';
const mcq = (id: string, question: string): PracticeItemV1 => ({ id, type: 'mcq', question, choices: ['a', 'b', 'c', 'd'], answer: 1 });
const mistake = (key: string, lang: 'en' | 'ja', at: number, itemId?: string): MistakeEntry => ({ key, itemId, lang, prompt: 'p', given: 'x', expected: 'y', at });

beforeEach(() => {
  content.bundled = null;
  content.bundledFails = false;
  useStore.setState({ ...initialState(), hydrated: true });
});

describe('prepareMistakes', () => {
  it('asks kana-lesson words, kana and Claude practice items again under their own keys', async () => {
    useStore.getState().addPracticePack({ unitId: UNIT, lang: 'en', addedAt: 5, items: [mcq('p1', 'Pick b')] });
    useStore.setState({
      mistakes: [
        mistake('practice:en-c01:p1', 'en', 1),
        mistake('practice:en-c01:deleted', 'en', 2), // its pack was removed: skipped
        mistake('gen:kana-word:kana-h01-word2', 'ja', 3),
        mistake('gen:kana-spell:kana-h01-word3', 'ja', 4),
        mistake('gen:kana-listen:kana-あ', 'ja', 5, 'kana-あ'),
      ],
    });
    const s = await prepareMistakes();
    expect(s.steps.map((x) => x.key)).toEqual([
      'gen:kana-listen:kana-あ',
      'gen:kana-spell:kana-h01-word3',
      'gen:kana-word:kana-h01-word2',
      'practice:en-c01:p1',
    ]);
    const kanaStep = s.steps[0];
    expect(kanaStep.kind === 'choice' && kanaStep.mode).toBe('kana-listen');
    const practice = s.steps[3];
    expect(practice.kind === 'choice' && practice.prompt).toBe('Pick b');
  });

  it('uses the packs on this device when the bundled file cannot load', async () => {
    content.bundledFails = true;
    useStore.getState().addPracticePack({ unitId: UNIT, lang: 'en', addedAt: 5, items: [mcq('p1', 'Local')] });
    useStore.setState({ mistakes: [mistake('practice:en-c01:p1', 'en', 1)] });
    const s = await prepareMistakes('en');
    expect(s.steps.map((x) => x.key)).toEqual(['practice:en-c01:p1']);
  });

  it('prefers the bundled item, as the practice session does', async () => {
    content.bundled = { items: [mcq('p1', 'Bundled')] };
    useStore.getState().addPracticePack({ unitId: UNIT, lang: 'en', addedAt: 5, items: [mcq('p1', 'Local')] });
    useStore.setState({ mistakes: [mistake('practice:en-c01:p1', 'en', 1)] });
    const s = await prepareMistakes('en');
    const st = s.steps[0];
    expect(st.kind === 'choice' && st.prompt).toBe('Bundled');
  });
});

describe('preparePractice', () => {
  it('plays an item once when a pasted pack was also added to the app', async () => {
    content.bundled = { items: [mcq('p1', 'Bundled'), mcq('p2', 'Two')] };
    useStore.getState().addPracticePack({ unitId: UNIT, lang: 'en', addedAt: 5, items: [mcq('p1', 'Local'), mcq('p3', 'Three')] });
    const s = await preparePractice(UNIT);
    expect(s.steps.map((x) => x.key).sort()).toEqual(['practice:en-c01:p1', 'practice:en-c01:p2', 'practice:en-c01:p3']);
    const p1 = s.steps.find((x) => x.key === 'practice:en-c01:p1');
    expect(p1?.kind === 'choice' && p1.prompt).toBe('Bundled');
  });
});

describe('prepareKana', () => {
  it('plays a long lesson part by part, continuing where the learner stopped', async () => {
    const first = await prepareKana('kana-h02');
    expect(first.kanaPart).toEqual({ index: 1, count: 2 });
    expect(first.id).toBe('kana:kana-h02#1');
    expect(first.title).toBe('か행·さ행 (1/2)');
    expect(first.newItemIds).toEqual(['kana-か', 'kana-き', 'kana-く', 'kana-け', 'kana-こ']);
    expect(first.steps[0].kind === 'tip' && first.steps[0].grammar.explanation).toBe('**か행**은 단어 첫머리에서 약하게 내요.');
    // part 1 only uses the words spelled with kana taught so far
    const spelled = first.steps.flatMap((x) => (x.kind === 'choice' && x.key.startsWith('gen:kana-word') ? [x.prompt ?? x.choices[x.answer].text] : []));
    expect(spelled.length).toBeGreaterThan(0);
    expect(spelled.every((w) => ['かお', 'いけ'].includes(w))).toBe(true);

    useStore.getState().completeKana('kana-h02#1');
    const second = await prepareKana('kana-h02');
    expect(second.kanaPart).toEqual({ index: 2, count: 2 });
    expect(second.newItemIds).toEqual(['kana-さ', 'kana-し', 'kana-す', 'kana-せ', 'kana-そ']);

    useStore.getState().completeKana('kana-h02');
    expect((await prepareKana('kana-h02')).kanaPart?.index).toBe(1); // replays cycle through the parts
    const short = await prepareKana('kana-h01');
    expect(short.kanaPart).toBeUndefined();
    expect(short.id).toBe('kana:kana-h01');
  });

  it('treats a lesson finished before it was split as done (a replay starts at part 1)', async () => {
    useStore.setState({ progress: { ...useStore.getState().progress, kana: { 'kana-h02': 1 } } });
    expect((await prepareKana('kana-h02')).kanaPart?.index).toBe(1);
  });
});
