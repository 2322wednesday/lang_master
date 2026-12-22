// @vitest-environment jsdom
// The pet cards outside the result screen. 나 keeps the last celebrated look while a hatch / evolution is
// still waiting to be shown (it replays on 오늘) and shows the whole name; 오늘's replay keeps the bar of the
// stage on screen ("ready to grow") until the motion has played, then the new stage's bar.
// Timezone-independent: the clock is an explicit +09:00 instant and the study day a DayKey.
import { StrictMode, act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PetState } from '../pet/pet';

vi.mock('../lib/sfx', () => ({
  unlockAudio: () => {},
  sfx: { correct: vi.fn(), wrong: vi.fn(), complete: vi.fn(), tap: vi.fn() },
}));

import { initialState, useStore } from '../state/store';
import { ConfirmHost } from '../components/common';
import { PET_MOTION_MS } from '../pet/PixelPet';
import { MePetCard } from './MePetCard';
import { TodayPet } from './TodayPet';

const NOW = Date.parse('2026-12-22T10:00:00+09:00');
const TODAY = '2026-12-22';

let root: Root | null = null;
let host: HTMLDivElement;

async function flush(ms = 0) {
  for (let i = 0; i < 4; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms / 4));
    });
}

async function render(el: ReactElement, totalXp: number, pet: PetState | undefined) {
  const s = initialState();
  s.settings.skin = 'default';
  s.stats.totalXp = totalXp;
  useStore.setState({ ...s, pet, hydrated: false });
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

const svgStage = (sel: string) => host.querySelector(`${sel} svg.pixel-pet`)?.getAttribute('data-stage');
const text = (sel: string) => host.querySelector(sel)?.textContent ?? null;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
});

beforeEach(() => localStorage.clear());

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
});

describe('나 · 치즈냥이 card', () => {
  it('keeps the 아기 look while its evolution waits to be celebrated; grows once it was', async () => {
    const pet: PetState = { name: '치즈', createdAt: Date.parse('2026-12-10T09:00:00+09:00'), hatchedAt: 1, seenStage: 1 };
    await render(<MePetCard today={TODAY} />, 1200, pet);
    expect(svgStage('.mp-stage')).toBe('1');
    expect(text('.mp-meta')).toBe('아기 · Lv 5');
    expect(text('.pt-grow-text')).toBe('어린이로 자랄 준비가 됐어요');
    expect(host.querySelector('.mp-step.now')?.textContent).toContain('아기');

    await act(async () => useStore.getState().markPetSeen(2));
    expect(svgStage('.mp-stage')).toBe('2');
    expect(text('.mp-meta')).toBe('어린이 · Lv 5');
    expect(text('.pt-grow-text')).toBe('청소년까지 3,300 XP · 약 28일');
  });

  it('shows the whole name (8 characters), never cut', async () => {
    await render(<MePetCard today={TODAY} />, 320, { name: '가나다라마바사아', createdAt: 1, hatchedAt: 1, seenStage: 1 });
    expect(text('.mp-name')).toBe('가나다라마바사아');
  });
});

describe('오늘 · a missed hatch replays', () => {
  it('the egg keeps its own full bar until it has hatched, then the kitten’s bar', async () => {
    // an old save: XP from before the pet existed, no record (nothing celebrated)
    await render(<TodayPet now={NOW} />, 600, undefined);
    expect(svgStage('.pt-card')).toBe('0');
    expect(text('.pt-grow-text')).toBe('알이 깨어날 준비가 됐어요');
    expect(text('.pt-grow-text')).not.toContain('어린이까지');

    await flush(PET_MOTION_MS.hatch + 300);
    expect(svgStage('.pt-card')).toBe('1');
    expect(text('.pt-grow-text')).toBe('어린이까지 400 XP · 약 4일');
    expect(useStore.getState().pet).toMatchObject({ name: '치즈', seenStage: 1 });
  });
});
