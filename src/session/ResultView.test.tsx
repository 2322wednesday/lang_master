// @vitest-environment jsdom
// The 치즈냥이 on the result screen: the first lesson hatches the egg and asks for a name, an evolution
// replaces its level-up line, a plain session shows the XP it grew. Reduced motion (matchMedia below)
// ends each motion at once, so only the naming pause is waited for.
import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '../engine/types';
import type { FinishReport } from '../engine/finish';
import type { PetState } from '../pet/pet';

vi.mock('../lib/sfx', () => ({
  unlockAudio: () => {},
  sfx: { correct: vi.fn(), wrong: vi.fn(), complete: vi.fn(), tap: vi.fn() },
}));

import { initialState, useStore } from '../state/store';
import { ConfirmHost } from '../components/common';
import { NAME_SHEET_DELAY_MS } from '../petui/hooks';
import { PET_MOTION_MS } from '../pet/PixelPet';
import { ResultView } from './ResultView';

const session: Session = {
  id: 'lesson:ja-x-l1',
  type: 'lesson',
  lang: 'ja',
  title: '히라가나 あ행',
  steps: [],
  newItemIds: [],
  reviewItemIds: [],
  xpBase: 10,
  retryWrong: true,
};

const report = (xp: number): FinishReport => ({
  xp,
  bonus: 0,
  accuracy: 1,
  perfect: true,
  seconds: 60,
  learned: 5,
  reviewed: 0,
  streakEvents: [],
  achievements: [],
  dayXp: xp,
  goal: 120,
  goalReachedNow: false,
  qualified: true,
  wrong: [],
});

let root: Root | null = null;
let host: HTMLDivElement;

async function flush(ms = 0) {
  for (let i = 0; i < 4; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms / 4));
    });
}

async function show(before: number, after: number, pet: PetState | undefined) {
  const s = initialState();
  s.settings.skin = 'default'; // the season would turn the Christmas skin on in December
  s.stats.totalXp = after;
  useStore.setState({ ...s, pet, hydrated: false });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <StrictMode>
        <ResultView session={session} report={report(after - before)} partial={false} hasAnswers routeKey="#/lesson/ja-x-l1" onRestart={() => {}} growth={{ before, after }} />
        <ConfirmHost />
      </StrictMode>,
    ),
  );
  await flush();
}

const card = () => host.querySelector('.rp-card') as HTMLElement;
const nameInput = () => document.body.querySelector<HTMLInputElement>('input.pn-input');

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
  window.matchMedia = ((q: string) => ({
    matches: q.includes('reduce'),
    media: q,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

beforeEach(() => localStorage.clear());

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
});

describe('ResultView · 치즈냥이', () => {
  it('first lesson: the egg hatches, is marked as seen, then the naming sheet asks (prefilled)', async () => {
    await show(0, 33, { name: '치즈', createdAt: Date.parse('2026-12-20T12:00:00+09:00') });
    expect(card().textContent).toContain('알이 깨어났어요! 아기 치즈냥이가 태어났어요.');
    expect(card().textContent).toContain('아기 · Lv 1');
    expect(useStore.getState().pet).toMatchObject({ name: '치즈', seenStage: 1 });
    expect(nameInput()).toBeNull(); // the hatch line comes first

    await flush(NAME_SHEET_DELAY_MS + 200);
    const input = nameInput()!;
    expect(input.value).toBe('치즈');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '나비');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const save = [...document.body.querySelectorAll('button')].find((b) => b.textContent?.includes('이 이름으로 할게요'))!;
    await act(async () => save.click());
    await flush();
    expect(useStore.getState().pet).toMatchObject({ name: '나비', seenStage: 1 });
    expect(nameInput()).toBeNull();
    expect(card().textContent).toContain('나비');
    expect(card().textContent).toContain('좋은 이름이에요! 잘\u00a0부탁해요.');
  });

  it('while the egg is still on screen the bar is the egg’s (full, "ready"), then the kitten’s fills from 0', async () => {
    const reduced = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...reduced(q), matches: false })) as typeof window.matchMedia;
    try {
      await show(0, 33, { name: '치즈', createdAt: Date.parse('2026-12-20T12:00:00+09:00') });
      const grow = () => card().querySelector('.pt-grow-text')?.textContent;
      expect(card().textContent).toContain('어? 알이 흔들려요…!');
      expect(grow()).toBe('알이 깨어날 준비가 됐어요');
      expect(card().textContent).not.toContain('어린이까지');

      await flush(PET_MOTION_MS.hatch + 300);
      expect(card().textContent).toContain('알이 깨어났어요! 아기 치즈냥이가 태어났어요.');
      expect(grow()).toBe('어린이까지 967 XP · 약 9일');
    } finally {
      window.matchMedia = reduced;
    }
  });

  it('a missed hatch with no pet record yet is celebrated here and creates the record', async () => {
    await show(600, 640, undefined);
    expect(card().textContent).toContain('알이 깨어났어요!');
    expect(useStore.getState().pet).toMatchObject({ name: '치즈', seenStage: 1 });
    await flush(NAME_SHEET_DELAY_MS + 200);
    expect(nameInput()?.value).toBe('치즈');
  });

  it('an evolution says itself (no "레벨 5 달성!") and asks for no name', async () => {
    await show(985, 1025, { name: '치즈', createdAt: 1, hatchedAt: 2, seenStage: 1 });
    expect(card().textContent).toContain('치즈가 어린이 치즈냥이로 자랐어요!');
    expect(card().textContent).not.toContain('레벨 5 달성');
    expect(card().textContent).toContain('어린이 · Lv 5');
    expect(useStore.getState().pet?.seenStage).toBe(2);
    await flush(NAME_SHEET_DELAY_MS + 200);
    expect(nameInput()).toBeNull();
  });

  it('without growth news: the XP it grew, its level and the bar to the next stage', async () => {
    const pet = { name: '치즈', createdAt: 1, hatchedAt: 2, seenStage: 1 } satisfies PetState;
    await show(200, 230, pet);
    expect(card().textContent).toContain('치즈가 30 XP만큼 자랐어요.');
    expect(card().textContent).toContain('아기 · Lv 2');
    expect(card().textContent).toContain('어린이까지 770 XP');
    expect(card().querySelector('[role="progressbar"]')).not.toBeNull();
    expect(useStore.getState().pet).toBe(pet); // nothing to mark
  });
});
