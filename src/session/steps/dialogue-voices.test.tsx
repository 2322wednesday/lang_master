// @vitest-environment jsdom
// A dialogue sounds like people talking to each other: every view says each line in its speaker's voice — the story
// card (new lines by themselves, each ▶, 전체 듣기), the dialogue that can be read again, and the unit page.
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dialogue, Lang, UnitContent } from '../../types/content';
import type { StoryStep } from '../../engine/types';
import type { Line } from '../../lib/spoken';

/** what was said, as "voice text" */
const said = vi.hoisted(() => [] as string[]);
vi.mock('../../lib/tts', () => ({
  ttsSupported: () => true,
  voicesFor: async () => [],
  unlockTts: () => {},
  stopSpeaking: () => {},
  isSpeaking: () => false,
  speak: async (text: string, _lang: Lang, o?: { voice?: string }) => void said.push(`${o?.voice} ${text}`),
  speakLines: async (lines: readonly Line[]) => void said.push(...lines.map((l) => (typeof l === 'string' ? `undefined ${l}` : `${l.voice} ${l.text}`))),
}));

import { initialState, useStore } from '../../state/store';
import { Guidebook } from '../../home/UnitParts';
import { DialogueRecall } from './parts';
import { StoryView } from './StoryView';

// the learner (나) has no gender of his own: he gets the voice that differs from the person he talks to
const dialogue: Dialogue = {
  id: 'ja-u98-d1',
  title: '카페에서',
  setting: '카페에서 주문해요.',
  speakers: { A: { name: '店員', gender: 'f' }, B: { name: '나' } },
  lines: [
    { speaker: 'A', text: 'いらっしゃいませ。', translation: '어서 오세요.' },
    { speaker: 'B', text: '{水|みず}をください。', translation: '물 주세요.' },
    { speaker: 'A', text: 'はい、どうぞ。', translation: '네, 여기요.' },
  ],
  questions: [],
};
const LINES = ['f1 いらっしゃいませ。', 'm1 水をください。', 'f1 はい、どうぞ。'];

let host: HTMLDivElement;
let root: Root | null = null;
async function render(el: ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(el));
}
const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
/** Presses every button of that name, and says what was heard since the last time. */
async function press(name: string, ms = 0) {
  const named = [...host.querySelectorAll('button')].filter((b) => (b.getAttribute('aria-label') ?? b.textContent)!.trim().startsWith(name));
  for (const b of named) await act(async () => b.click());
  await wait(ms);
  return said.splice(0);
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = () => {};
});
beforeEach(() => {
  said.length = 0;
  useStore.setState({ ...initialState(), hydrated: true });
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host.remove();
});

describe('dialogue lines in their speakers’ voices', () => {
  it('story card: new lines by themselves, each ▶ and 전체 듣기', async () => {
    const step = { kind: 'story', key: 's', lang: 'ja', dialogue, showKoPron: false } as unknown as StoryStep;
    await render(<StoryView step={step} autoplay onContinue={() => {}} />);
    await wait(300);
    expect(said.splice(0)).toEqual([LINES[0]]);
    expect(await press('다음 대사', 300)).toEqual([LINES[1]]);
    expect(await press('다음 대사', 300)).toEqual([LINES[2]]);
    expect(await press('이 대사 듣기')).toEqual(LINES);
    expect(await press('전체 듣기')).toEqual(LINES);
  });

  it('story questions: 대화 다시 보기', async () => {
    await render(<DialogueRecall dialogue={dialogue} lang="ja" />);
    await press('대화 다시 보기');
    expect(await press('이 대사 듣기')).toEqual(LINES);
  });

  it('unit page: each ▶ and 전체 듣기', async () => {
    const unit = { id: 'ja-u98', lang: 'ja', grammar: [], items: [], dialogues: [dialogue], lessons: [], exercises: [] } as unknown as UnitContent;
    await render(<Guidebook unit={unit} ko="hide" cards={{}} />);
    expect(await press('듣기')).toEqual(LINES);
    expect(await press('전체 듣기')).toEqual(LINES);
  });
});
