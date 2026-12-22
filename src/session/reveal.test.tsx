// @vitest-environment jsdom
// After answering: the right and the picked choice come up above the feedback sheet (revealChoices), once
// the sheet has slid up (FeedbackSheet onShown).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChoiceStep, Session } from '../engine/types';

vi.mock('../lib/tts', () => ({
  ttsSupported: () => true,
  voicesFor: async () => [],
  unlockTts: () => {},
  stopSpeaking: vi.fn(),
  isSpeaking: () => false,
  speak: vi.fn(() => Promise.resolve()),
  speakLines: vi.fn(() => Promise.resolve()),
}));

import { initialState, useStore } from '../state/store';
import { FeedbackSheet } from './FeedbackSheet';
import { revealChoices } from './reveal';

/** a fixed box for an element (jsdom has no layout) */
function boxAt(el: Element, top: number, bottom: number) {
  el.getBoundingClientRect = () => ({ left: 0, right: 390, top, bottom, width: 390, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
}

/** session > header.ss-top + .ss-stage (choices) + section.ss-feedback */
function page(choices: [string, number, number, boolean?][], barBottom = 56, sheetTop = 500) {
  const session = document.createElement('div');
  session.className = 'session';
  const bar = document.createElement('header');
  bar.className = 'ss-top';
  boxAt(bar, 0, barBottom);
  const stage = document.createElement('div');
  stage.className = 'ss-stage';
  for (const [state, top, bottom, noted] of choices) {
    const b = document.createElement('button');
    b.className = `choice ss-choice ${state}`;
    boxAt(b, top, bottom);
    if (noted) b.innerHTML = '<span class="ss-choice-note">뜻</span>';
    stage.appendChild(b);
  }
  const sheet = document.createElement('section');
  sheet.className = 'ss-feedback';
  boxAt(sheet, sheetTop, 844);
  session.append(bar, stage, sheet);
  document.body.appendChild(session);
  return { session, stage, sheet };
}

let scrollBy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  scrollBy = vi.fn();
  window.scrollBy = scrollBy as unknown as typeof window.scrollBy;
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('revealChoices', () => {
  it('scrolls the right and the picked choice up above the sheet', () => {
    const { stage, sheet } = page([
      ['dim', 300, 380],
      ['bad', 390, 470],
      ['ok', 480, 560],
    ]);
    revealChoices(stage, sheet);
    expect(scrollBy).toHaveBeenCalledWith({ top: 560 - (500 - 12), behavior: 'smooth' });
  });

  it('shows the right one when both do not fit', () => {
    const both = page([
      ['bad', 100, 300],
      ['ok', 400, 640],
    ]);
    revealChoices(both.stage, both.sheet);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 640 - (500 - 12), behavior: 'smooth' });
  });

  it('shows the meaning line of a right choice taller than the room, else its top', () => {
    const noted = page([
      ['bad', 60, 120],
      ['ok', 300, 800, true],
    ]);
    revealChoices(noted.stage, noted.sheet);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 800 - (500 - 12), behavior: 'smooth' });
    document.body.innerHTML = '';
    const bare = page([['ok', 300, 800]]);
    revealChoices(bare.stage, bare.sheet);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 300 - (56 + 12), behavior: 'smooth' });
  });

  it('scrolls back up to a choice hidden under the top bar', () => {
    const { stage, sheet } = page([
      ['ok', 20, 100],
      ['bad', 200, 280],
    ]);
    revealChoices(stage, sheet);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 20 - (56 + 12), behavior: 'smooth' });
  });

  it('does nothing when they are in view, there are no choices or there is no room', () => {
    revealChoices(page([['ok', 300, 400]]).stage, document.querySelector('.ss-feedback'));
    document.body.innerHTML = '';
    const both = page([
      ['bad', 80, 160],
      ['ok', 380, 480],
    ]);
    revealChoices(both.stage, both.sheet);
    document.body.innerHTML = '';
    const none = page([]);
    revealChoices(none.stage, none.sheet);
    revealChoices(null, none.sheet);
    document.body.innerHTML = '';
    const full = page([['ok', 300, 400]], 56, 60); // the sheet reaches the top bar: no room at all
    revealChoices(full.stage, full.sheet);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('jumps instead of gliding when the learner prefers reduced motion', () => {
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      const { stage, sheet } = page([['ok', 480, 560]]);
      revealChoices(stage, sheet);
      expect(scrollBy).toHaveBeenCalledWith({ top: 72, behavior: 'auto' });
    } finally {
      window.matchMedia = mm;
    }
  });
});

describe('FeedbackSheet onShown', () => {
  const step: ChoiceStep = {
    kind: 'choice',
    mode: 'meaning',
    key: 'gen:meaning:en-t99-w01',
    lang: 'en',
    itemIds: ['en-t99-w01'],
    instruction: '알맞은 뜻을 고르세요',
    prompt: 'exceed',
    choices: [
      { text: '넘어서다', lang: 'ko' },
      { text: '미루다', lang: 'ko' },
    ],
    answer: 0,
  };
  const session = { id: 's', type: 'review', lang: 'en', title: '복습', steps: [step] } as unknown as Session;
  let root: Root | null = null;
  let host: HTMLDivElement;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });
  beforeEach(() => {
    useStore.setState({ ...initialState(), hydrated: true });
    vi.useFakeTimers();
  });
  afterEach(async () => {
    if (root) await act(async () => root!.unmount());
    root = null;
    vi.useRealTimers();
  });

  async function show(onShown: (el: HTMLElement) => void) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () =>
      root!.render(<FeedbackSheet session={session} step={step} result={{ correct: true, given: '넘어서다', expected: '넘어서다' }} autoplay={false} onContinue={() => {}} onShown={onShown} />),
    );
    return host.querySelector<HTMLElement>('.ss-feedback')!;
  }

  it('calls back once when its own slide-up ends', async () => {
    const onShown = vi.fn();
    const el = await show(onShown);
    await act(async () => void el.querySelector('.ss-fb-next')!.dispatchEvent(new Event('animationend', { bubbles: true }))); // a child's: not yet
    expect(onShown).not.toHaveBeenCalled();
    await act(async () => void el.dispatchEvent(new Event('animationend')));
    expect(onShown).toHaveBeenCalledTimes(1);
    expect(onShown).toHaveBeenCalledWith(el);
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(onShown).toHaveBeenCalledTimes(1);
  });

  it('does not call back once the learner has touched or scrolled the page', async () => {
    for (const ev of [new Event('pointerdown'), new Event('wheel'), new KeyboardEvent('keydown', { key: 'ArrowUp' })]) {
      const onShown = vi.fn();
      const el = await show(onShown);
      await act(async () => void document.body.dispatchEvent(ev));
      await act(async () => void el.dispatchEvent(new Event('animationend')));
      await act(async () => void vi.advanceTimersByTime(1000));
      expect(onShown).not.toHaveBeenCalled();
      await act(async () => root!.unmount());
      root = null;
    }
  });

  it('calls back after 400 ms when there is no animation (reduced motion)', async () => {
    const onShown = vi.fn();
    await show(onShown);
    await act(async () => void vi.advanceTimersByTime(399));
    expect(onShown).not.toHaveBeenCalled();
    await act(async () => void vi.advanceTimersByTime(1));
    expect(onShown).toHaveBeenCalledTimes(1);
  });
});
