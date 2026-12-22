// @vitest-environment jsdom
// Choice notes and tap-to-gloss in the step views: in questions nothing before the answer (it would give it
// away), everything after it, nothing in exam mode (no reveal per question); always on in intro cards,
// stories and shadowing; recall cards once flipped.
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BuildStep, ChoiceStep, IntroStep, SpeakStep, StoryStep, TypeStep } from '../../engine/types';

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

import { clearGlosses, registerGlosses } from '../../lib/gloss';
import { initialState, useStore } from '../../state/store';
import { useGlossPopover } from '../../components/GlossText';
import { BuildView } from './BuildView';
import { ChoiceView } from './ChoiceView';
import { IntroView } from './IntroView';
import { SpeakView } from './SpeakView';
import { StoryView } from './StoryView';
import { TypeView } from './TypeView';

let host: HTMLDivElement;
let root: Root | null = null;

async function render(el: ReactElement) {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  await act(async () => root!.render(el));
}

const noop = () => {};
const runs = () => [...host.querySelectorAll<HTMLElement>('.gl-run')].map((r) => r.textContent);
const notes = () => [...host.querySelectorAll('.ss-choice')].map((c) => c.querySelector('.ss-choice-note')?.textContent ?? null);

const EXAMPLE = 'Please verify the figures before Friday.';
const fill: ChoiceStep = {
  kind: 'choice',
  mode: 'fill',
  key: 'gen:fill:en-t99-w04',
  lang: 'en',
  itemIds: ['en-t99-w04'],
  instruction: '빈칸에 알맞은 말을 고르세요',
  sentence: 'Please ___ the figures before Friday.',
  glossKey: EXAMPLE,
  translation: '금요일 전에 수치를 확인해 주세요.',
  choices: [
    { text: 'verify', lang: 'en', itemId: 'en-t99-w04', note: '확인하다, 검증하다', noteLang: 'ko' },
    { text: 'allocate', lang: 'en', itemId: 'en-t99-w02', note: '배분하다', noteLang: 'ko' },
    { text: 'postpone', lang: 'en', itemId: 'en-t99-w03', note: '미루다', noteLang: 'ko' },
  ],
  answer: 0,
};

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
});

beforeEach(() => {
  useStore.setState({ ...initialState(), hydrated: true });
  registerGlosses({
    [EXAMPLE]: [
      { text: 'verify', ko: '확인하다' },
      { text: 'figures', ko: '수치' },
      { text: 'before', ko: '~ 전에' },
    ],
    'Could you take another look?': [{ text: 'take another look', ko: '다시 한번 보다', base: 'take a look' }],
    'Let me circle back on this tomorrow.': [
      { text: 'circle back', ko: '다시 논의하다' },
      { text: 'tomorrow', ko: '내일' },
    ],
  });
});

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
  clearGlosses();
  useGlossPopover.setState({ open: null });
});

describe('ChoiceView after answering', () => {
  it('shows the meaning of every choice only once answered', async () => {
    await render(<ChoiceView step={fill} revealed={false} exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(notes()).toEqual([null, null, null]);
    await act(async () => host.querySelectorAll<HTMLButtonElement>('.ss-choice')[2].click());
    expect(notes()).toEqual([null, null, null]);

    await render(<ChoiceView step={fill} revealed exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(notes()).toEqual(['확인하다, 검증하다', '배분하다', '미루다']);
    expect(host.querySelector('.ss-choices')?.classList.contains('noted')).toBe(true);
  });

  it('makes the sentence tappable only once answered, without the blanked word', async () => {
    await render(<ChoiceView step={fill} revealed={false} exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(runs()).toEqual([]);
    await render(<ChoiceView step={fill} revealed exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(runs()).toEqual(['figures', 'before']);
    const cloze = host.querySelector('.ss-cloze')!;
    expect(cloze.querySelector('.ss-blank')).not.toBeNull();
    expect(cloze.textContent).toContain('Please');
    expect(cloze.textContent).toContain('the figures before Friday.');
  });

  it('shows no notes and nothing tappable in exam mode', async () => {
    await render(<ChoiceView step={fill} revealed exam autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(notes()).toEqual([null, null, null]);
    expect(runs()).toEqual([]);
  });

  it('glosses a respond line once answered', async () => {
    const respond: ChoiceStep = {
      kind: 'choice',
      mode: 'respond',
      key: 'auth:en-c99-x01',
      lang: 'en',
      itemIds: [],
      instruction: '알맞은 대답을 고르세요',
      prompt: 'Could you take another look?',
      promptLang: 'en',
      choices: [
        { text: 'Sure, I’ll check it again.', lang: 'en', note: '네, 다시 확인할게요.', noteLang: 'ko' },
        { text: 'It looks nice on you.', lang: 'en', note: '잘 어울리네요.', noteLang: 'ko' },
      ],
      answer: 0,
    };
    await render(<ChoiceView step={respond} revealed={false} exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(runs()).toEqual([]);
    await render(<ChoiceView step={respond} revealed exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(runs()).toEqual(['take another look']);
    expect(notes()).toEqual(['네, 다시 확인할게요.', '잘 어울리네요.']);
  });

  it('keeps old steps without notes as they were', async () => {
    const old: ChoiceStep = { ...fill, glossKey: undefined, choices: fill.choices.map(({ text, lang, itemId }) => ({ text, lang, itemId })) };
    await render(<ChoiceView step={old} revealed exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(notes()).toEqual([null, null, null]);
    expect(host.querySelector('.ss-choices')?.classList.contains('noted')).toBe(false);
  });
});

describe('TypeView after answering', () => {
  it('glosses the words around the typed answer', async () => {
    const step: TypeStep = {
      kind: 'type',
      key: 'gen:type:en-t99-w04',
      lang: 'en',
      itemIds: ['en-t99-w04'],
      instruction: '빈칸에 알맞은 단어를 입력하세요',
      prompt: '확인하다',
      sentence: 'Please ___ the figures before Friday.',
      glossKey: EXAMPLE,
      answers: ['verify'],
    };
    await render(<TypeView step={step} revealed={false} exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(runs()).toEqual([]);
    await render(<TypeView step={step} revealed exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(runs()).toEqual(['figures', 'before']);
    expect(host.querySelector('.ss-blank input')).not.toBeNull();
  });
});

const SENT = 'Let me circle back on this tomorrow.';

describe('always on outside questions', () => {
  it('glosses the example of a new item and the lines of a story', async () => {
    const intro: IntroStep = {
      kind: 'intro',
      key: 'intro:en-b99-e01',
      lang: 'en',
      itemIds: ['en-b99-e01'],
      showKoPron: false,
      item: { id: 'en-b99-e01', lang: 'en', kind: 'expression', text: 'circle back', meaning: '다시 논의하다', examples: [{ text: SENT, translation: '내일 다시 얘기할게요.' }] },
    };
    await render(<IntroView step={intro} autoplay={false} onContinue={noop} />);
    expect(runs()).toEqual(['circle back', 'tomorrow']);

    const story: StoryStep = {
      kind: 'story',
      key: 'story:en-b99-d1',
      lang: 'en',
      itemIds: [],
      showKoPron: false,
      dialogue: {
        id: 'en-b99-d1',
        title: '회의 뒤',
        setting: '회의가 끝나고 복도에서',
        speakers: { a: { name: 'Mia' } },
        lines: [{ speaker: 'a', text: SENT, translation: '내일 다시 얘기할게요.' }],
        questions: [],
      },
    };
    await render(<StoryView step={story} autoplay={false} onContinue={noop} />);
    expect(runs()).toEqual(['circle back', 'tomorrow']);
  });

  it('glosses a shadowing sentence at once and a recall sentence once flipped', async () => {
    const speak: SpeakStep = { kind: 'speak', mode: 'shadow', key: 'gen:shadow:en-b99-e01', lang: 'en', itemIds: [], instruction: '따라 말해 보세요', text: SENT, translation: '내일 다시 얘기할게요.' };
    await render(<SpeakView step={speak} autoplay={false} speechAutoScore={false} onSubmit={noop} />);
    expect(runs()).toEqual(['circle back', 'tomorrow']);

    await act(async () => root!.unmount());
    root = null;
    host.remove();
    await render(<SpeakView step={{ ...speak, mode: 'recall', key: 'gen:speak:en-b99-e01' }} autoplay={false} speechAutoScore={false} onSubmit={noop} />);
    expect(runs()).toEqual([]);
    const flip = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('말해 봤어요'))!;
    await act(async () => flip.click());
    expect(runs()).toEqual(['circle back', 'tomorrow']);
  });
});

describe('dictation', () => {
  it('glosses the sentence only once it is revealed', async () => {
    const step: BuildStep = {
      kind: 'build',
      key: 'gen:dictation:en-b99-e01',
      lang: 'en',
      itemIds: [],
      instruction: '듣고 순서대로 고르세요',
      prompt: SENT,
      promptLang: 'en',
      audio: [SENT],
      listenOnly: true,
      bank: ['Let me', 'circle back', 'on this', 'tomorrow.'],
      answers: [['Let me', 'circle back', 'on this', 'tomorrow.']],
    };
    await render(<BuildView step={step} revealed={false} exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(runs()).toEqual([]);
    expect(host.textContent).not.toContain(SENT);
    await render(<BuildView step={step} revealed exam={false} autoplay={false} onPlay={noop} onAutoplay={noop} onSubmit={noop} />);
    expect(runs()).toEqual(['circle back', 'tomorrow']);
  });
});
