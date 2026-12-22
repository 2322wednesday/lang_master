// @vitest-environment jsdom
// The small 치즈냥이 in the session top bar: it hops (+N XP) after a right answer and shakes after a wrong
// one; the first lesson shows the egg; a checkpoint (exam mode) gets no reactions and no XP floats.
import { StrictMode, act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, Step } from '../engine/types';
import type { FinishReport } from '../engine/finish';

vi.mock('../engine/finish', async (importOriginal) => {
  const real = await importOriginal<typeof import('../engine/finish')>();
  return {
    ...real,
    finishSession: async (session: Session): Promise<FinishReport> => ({
      xp: 3,
      bonus: 0,
      accuracy: 0.5,
      perfect: false,
      seconds: 30,
      learned: 0,
      reviewed: 0,
      streakEvents: [],
      achievements: [],
      score: session.type === 'checkpoint' ? 50 : undefined,
      passed: session.type === 'checkpoint' ? false : undefined,
      dayXp: 3,
      goal: 120,
      goalReachedNow: false,
      qualified: true,
      wrong: [],
    }),
  };
});
vi.mock('../lib/tts', () => ({
  ttsSupported: () => false,
  voicesFor: async () => [],
  unlockTts: () => {},
  stopSpeaking: () => {},
  isSpeaking: () => false,
  speak: () => Promise.resolve(),
  speakLines: () => Promise.resolve(),
}));
vi.mock('../lib/sfx', () => ({
  unlockAudio: () => {},
  sfx: { correct: vi.fn(), wrong: vi.fn(), complete: vi.fn(), tap: vi.fn() },
}));

import { initialState, useStore } from '../state/store';
import { ConfirmHost } from '../components/common';
import { REACTION_MS } from '../petui/SessionPet';
import { SessionRunner } from './SessionRunner';

const choice = (key: string, extra: Partial<Extract<Step, { kind: 'choice' }>> = {}): Step => ({
  kind: 'choice',
  mode: 'meaning',
  key,
  lang: 'ja',
  itemIds: ['ja-x-w01'],
  instruction: '알맞은 뜻을 고르세요',
  prompt: '{水|みず}',
  promptLang: 'ja',
  choices: [
    { text: '물', lang: 'ko', itemId: 'ja-x-w01' },
    { text: '불', lang: 'ko', itemId: 'ja-x-w02' },
  ],
  answer: 0,
  ...extra,
});

const session = (over: Partial<Session> = {}): Session => ({
  id: 'lesson:ja-x-l1',
  type: 'lesson',
  lang: 'ja',
  title: '카페에서 주문하기',
  steps: [choice('gen:meaning:a'), choice('gen:meaning:b')],
  newItemIds: [],
  reviewItemIds: [],
  xpBase: 10,
  retryWrong: false,
  ...over,
});

let root: Root | null = null;
let host: HTMLDivElement;

async function flush(ms = 0) {
  for (let i = 0; i < 4; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
}

async function render(el: ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <StrictMode>
        {el}
        <ConfirmHost />
      </StrictMode>,
    ),
  );
  await flush();
}

function button(text: string, exact = false): HTMLButtonElement {
  const el = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => (exact ? b.textContent?.trim() === text : b.textContent?.includes(text)));
  if (!el) throw new Error(`no button "${text}" in: ${host.textContent}`);
  return el;
}

async function click(el: HTMLElement) {
  await act(async () => el.click());
  await flush();
}

async function answer(pick: string, confirm: '확인' | '다음') {
  await click(button(pick));
  await click(button(confirm, true));
}

const pet = () => host.querySelector('.ss-top .sp') as HTMLElement | null;
const svg = () => pet()?.querySelector('svg.pixel-pet') as SVGElement | null;
const runner = (s: Session, route = '#/lesson/ja-x-l1') => <SessionRunner prepare={() => Promise.resolve(s)} routeKey={route} onRestart={() => {}} />;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  const s = initialState();
  s.settings.skin = 'default';
  s.settings.claude = { ...s.settings.claude, explained: true };
  s.stats.totalXp = 250; // a hatched 아기
  useStore.setState({ ...s, pet: { name: '치즈', createdAt: 1, hatchedAt: 2, seenStage: 1 }, hydrated: false });
});

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
});

describe('SessionRunner · 치즈냥이', () => {
  it('hops with +XP on a right answer and shakes on a wrong one, without covering the step', async () => {
    await render(runner(session()));
    await click(button('시작하기'));
    expect(pet()).not.toBeNull();
    expect(pet()!.classList.contains('egg')).toBe(false);
    expect(pet()!.getAttribute('aria-hidden')).toBe('true');
    expect(svg()!.getAttribute('class')).not.toMatch(/pp-cheer|pp-shake/);

    await answer('물', '확인');
    expect(svg()!.getAttribute('class')).toContain('pp-cheer');
    expect(pet()!.querySelector('.sp-xp')?.textContent).toBe('+1 XP');
    await click(button('계속', true));

    await answer('불', '확인');
    expect(svg()!.getAttribute('class')).toContain('pp-shake');
    expect(pet()!.querySelector('.sp-xp')).toBeNull();
  });

  it('sits still between reactions: no breathing, blinking or rocking while the learner answers', async () => {
    await render(runner(session()));
    await click(button('시작하기'));
    const cls = () => svg()!.getAttribute('class') ?? '';
    expect(cls()).toContain('pp-still');
    expect(cls()).not.toContain('pp-idle');

    await answer('물', '확인');
    expect(cls()).toContain('pp-cheer');
    await flush(Math.ceil(REACTION_MS / 4) + 40); // flush() waits 4 × ms
    expect(cls()).toContain('pp-still');
    expect(cls()).not.toMatch(/pp-idle|pp-cheer/);
  });

  it('shows the egg in the first lesson (no pet grown yet), resting without rocking', async () => {
    useStore.setState({ pet: { name: '치즈', createdAt: 1 }, stats: { ...useStore.getState().stats, totalXp: 0 } });
    await render(runner(session()));
    await click(button('시작하기'));
    expect(pet()!.classList.contains('egg')).toBe(true);
    expect(svg()!.getAttribute('class')).toContain('pp-egg');
    expect(svg()!.getAttribute('class')).toContain('pp-still');
    expect(svg()!.getAttribute('data-crack')).toBe('0');
  });

  it('keeps the egg while its hatch has not been shown yet (a result screen left mid-hatch)', async () => {
    useStore.setState({ pet: { name: '치즈', createdAt: 1 }, stats: { ...useStore.getState().stats, totalXp: 33 } });
    await render(runner(session()));
    await click(button('시작하기'));
    expect(pet()!.classList.contains('egg')).toBe(true);
    expect(svg()!.getAttribute('data-stage')).toBe('0');
    expect(svg()!.getAttribute('data-crack')).toBe('3'); // about to hatch: it does on this session's result screen
  });

  it('stays calm in a checkpoint: no reactions, no XP floats', async () => {
    const q = (key: string, section: string): Step => choice(key, { mode: 'test', section, itemIds: [] });
    const exam = session({ id: 'checkpoint:cp1', type: 'checkpoint', title: 'N5 체크포인트 1', steps: [q('a1', '어휘'), q('a2', '문법')], passScore: 70 });
    await render(runner(exam, '#/test/cp1'));
    await click(button('시작하기'));
    expect(pet()).not.toBeNull();
    await answer('물', '다음');
    expect(svg()!.getAttribute('class')).not.toMatch(/pp-cheer|pp-shake/);
    expect(host.querySelector('.sp-xp')).toBeNull();
    await answer('불', '다음');
    expect(host.querySelector('.sp-xp')).toBeNull();
    expect(host.textContent).toContain('50점');
  });
});
