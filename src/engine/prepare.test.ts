// 오답 다시 풀기 and Claude practice sessions: every kind of mistake key resolves to a step that keeps
// the key (so a right answer clears it), and practice items shared by several packs play once.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { KanaContent } from '../types/content';
import type { MistakeEntry, PracticeItemV1 } from '../types/state';

const content = vi.hoisted(() => ({ bundled: null as { items: PracticeItemV1[] } | null, bundledFails: false }));

vi.mock('../lib/content', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/content')>();
  const kana: KanaContent = {
    chars: ['あ:a:아', 'い:i:이', 'う:u:우', 'え:e:에', 'お:o:오'].map((x) => {
      const [char, romaji, koPron] = x.split(':');
      return { char, romaji, koPron, row: 'あ행', script: 'hiragana' as const, group: 'basic' as const };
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
import { prepareMistakes, preparePractice } from './prepare';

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
