// @vitest-environment jsdom
// Content QA regressions in the step views and the item page: Korean instructions and prompts with
// **bold** / ruby, the kana lesson's notes card, っ / ー never played on their own, item notes with RichText.
import { StrictMode, act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from '../../types/content';
import type { ChoiceStep, IntroStep, MatchStep, TipStep } from '../../engine/types';

const items = vi.hoisted(() => ({ current: null as Item | null }));

vi.mock('../../lib/tts', () => ({
  ttsSupported: () => true,
  voicesFor: async () => [],
  unlockTts: () => {},
  stopSpeaking: vi.fn(),
  isSpeaking: () => false,
  speak: vi.fn(() => Promise.resolve()),
  speakLines: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../lib/sfx', () => ({ unlockAudio: () => {}, sfx: { correct: vi.fn(), wrong: vi.fn(), complete: vi.fn(), tap: vi.fn() } }));
vi.mock('../../lib/content', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/content')>();
  return {
    ...real,
    loadItem: (id: string) => Promise.resolve(items.current && items.current.id === id ? items.current : undefined),
    loadItems: async (ids: string[]) => new Map(ids.flatMap((id) => (items.current?.id === id ? [[id, items.current] as const] : []))),
    loadUnit: () => Promise.reject(new Error('no unit')),
  };
});

import { speak, speakLines } from '../../lib/tts';
import { initialState, useStore } from '../../state/store';
import { kanaItem } from '../../lib/items';
import { ChoiceView } from './ChoiceView';
import { IntroView } from './IntroView';
import { MatchView } from './MatchView';
import { TipView } from './TipView';
import ItemDetail from '../../screens/ItemDetail';

let host: HTMLDivElement;
let root: Root | null = null;

async function flush(ms = 0) {
  for (let i = 0; i < 3; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
}

async function render(el: ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(<StrictMode>{el}</StrictMode>));
  await flush();
}

const noop = () => {};
const played = () => [...vi.mocked(speak).mock.calls.map((c) => c[0]), ...vi.mocked(speakLines).mock.calls.flatMap((c) => c[0])];

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
});

beforeEach(() => {
  vi.mocked(speak).mockClear();
  vi.mocked(speakLines).mockClear();
  useStore.setState({ ...initialState(), hydrated: true });
  useStore.getState().setSettings({ furigana: true, autoplayAudio: true, sound: true });
});

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
});

describe('authored exercises', () => {
  const step: ChoiceStep = {
    kind: 'choice',
    mode: 'test',
    key: 'auth:ja-u03-x01',
    lang: 'ja',
    itemIds: [],
    instruction: '**밑줄 친** 말과 뜻이 가까운 것을 고르세요',
    prompt: "'{水|みず}'는 **한국어**로?",
    promptLang: 'ko',
    situation: '{駅|えき}에서 길을 물어요',
    choices: [
      { text: '물', lang: 'ko' },
      { text: '불', lang: 'ko' },
    ],
    answer: 0,
  };

  it('renders the Korean instruction, prompt and situation with bold and furigana', async () => {
    await render(<ChoiceView step={step} revealed={false} exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    const instruction = host.querySelector('.ss-instruction')!;
    expect(instruction.textContent).toBe('밑줄 친 말과 뜻이 가까운 것을 고르세요');
    expect(instruction.querySelector('strong')?.textContent).toBe('밑줄 친');
    const prompt = host.querySelector('.ss-ko-prompt')!;
    expect(prompt.textContent).not.toContain('**');
    expect(prompt.textContent).not.toContain('{');
    expect(prompt.querySelector('strong')?.textContent).toBe('한국어');
    expect(prompt.querySelector('ruby')?.textContent).toContain('水');
    expect(prompt.querySelector('rt')?.textContent).toBe('みず');
    const situation = host.querySelector('.ss-situation')!;
    expect(situation.querySelector('rt')?.textContent).toBe('えき');
    expect(situation.textContent).not.toContain('|');
  });
});

describe('kana lessons', () => {
  it('shows the lesson notes as an "알아 두기" card', async () => {
    const tip: TipStep = {
      kind: 'tip',
      key: 'tip:kana-h15-notes',
      lang: 'ja',
      itemIds: [],
      label: '알아 두기',
      grammar: { id: 'kana-h15-notes', title: '촉음 っ (작은 つ)', explanation: '작은 っ는 소리 없이 **한 박자를 쉬는** 표시예요. きて는 2박이에요.', examples: [] },
    };
    await render(<TipView step={tip} showKoPron onContinue={noop} />);
    expect(host.querySelector('.ss-eyebrow')?.textContent).toContain('알아 두기');
    expect(host.querySelector('.ss-eyebrow')?.textContent).not.toContain('문법 포인트');
    const body = host.querySelector('.ss-tip-body')!;
    expect(body.querySelector('strong')?.textContent).toBe('한 박자를 쉬는');
    expect([...body.querySelectorAll('[lang="ja"]')].map((e) => e.textContent)).toEqual(['っ', 'きて']);
  });

  const kanaChar = (char: string, koPron: string) => ({ char, romaji: '', koPron, row: '', script: 'hiragana' as const, group: 'sokuon' as const });

  it('never plays っ on its own: no autoplay, no ▶ — a word with it instead', async () => {
    const item = { ...kanaItem(kanaChar('っ', '한 박자 쉼')), examples: [{ text: 'きって', translation: '우표', koPron: '킷테' }] };
    const step: IntroStep = { kind: 'intro', key: 'intro:kana-っ', lang: 'ja', itemIds: [item.id], item, showKoPron: true };
    await render(<IntroView step={step} autoplay onContinue={noop} />);
    await flush(400);
    expect(played()).toEqual([]);
    expect(host.querySelector('.ss-intro-head button')).toBeNull();
    const word = [...host.querySelectorAll('button')].find((b) => b.getAttribute('aria-label')?.includes('단어 듣기') || b.textContent?.includes('단어 듣기'));
    expect(word).toBeDefined();
    expect(host.querySelector('.ss-example')?.textContent).toContain('きって');
  });

  it('still plays an ordinary kana on show', async () => {
    const item = kanaItem(kanaChar('つ', '츠'));
    const step: IntroStep = { kind: 'intro', key: 'intro:kana-つ', lang: 'ja', itemIds: [item.id], item, showKoPron: true };
    await render(<IntroView step={step} autoplay onContinue={noop} />);
    await flush(400);
    expect(played()).toContain('つ');
  });

  it('says nothing when ー or っ is tapped in a match', async () => {
    const step: MatchStep = {
      kind: 'match',
      key: 'gen:match:t',
      lang: 'ja',
      itemIds: [],
      instruction: '',
      pairs: [
        { id: 'kana-ー', left: 'ー', right: '앞 모음 길게', leftLang: 'ja', rightLang: 'ko' },
        { id: 'kana-つ', left: 'つ', right: '츠', leftLang: 'ja', rightLang: 'ko' },
      ],
    };
    await render(<MatchView step={step} autoplay onDone={noop} />);
    const left = [...host.querySelectorAll<HTMLButtonElement>('.ss-match-col')[0].querySelectorAll('button')];
    await act(async () => left.find((b) => b.textContent?.includes('ー'))!.click());
    expect(played()).toEqual([]);
    await act(async () => left.find((b) => b.textContent?.includes('ー'))!.click()); // unselect
    await act(async () => left.find((b) => b.textContent?.includes('つ'))!.click());
    expect(played()).toContain('つ');
  });
});

describe('item page', () => {
  it('renders the note with bold and furigana', async () => {
    items.current = {
      id: 'ja-u01-w01',
      lang: 'ja',
      kind: 'word',
      text: '{水|みず}',
      reading: 'みず',
      meaning: '물',
      note: '**주의**: お{冷|ひ}や라고도 해요.\n식당에서 자주 들어요.',
      examples: [],
    };
    await render(<ItemDetail route={{ name: 'item', params: { itemId: 'ja-u01-w01' }, path: '/item/ja-u01-w01' }} />);
    await flush(50);
    const note = host.querySelector('.pr-note-text')!;
    expect(note).not.toBeNull();
    expect(note.textContent).not.toContain('**');
    expect(note.textContent).not.toContain('|');
    expect(note.querySelector('strong')?.textContent).toBe('주의');
    expect(note.querySelector('rt')?.textContent).toBe('ひ');
    expect(note.querySelector('br')).not.toBeNull();
  });

  it('has no ▶ for っ on its own', async () => {
    items.current = kanaItem({ char: 'っ', romaji: '', koPron: '한 박자 쉼', row: '촉음', script: 'hiragana', group: 'sokuon' });
    await render(<ItemDetail route={{ name: 'item', params: { itemId: items.current.id }, path: `/item/${items.current.id}` }} />);
    await flush(50);
    expect(host.textContent).toContain('っ');
    expect(host.querySelector('.pr-audio')).toBeNull();
  });
});
