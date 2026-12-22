// @vitest-environment jsdom
// Onboarding's egg step (before 마무리): the egg (tap → a little hop), a name field prefilled with 치즈
// that refuses an empty name, namePet on 다음, and the one-line Christmas note only in that skin.
import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Route } from '../lib/router';
import type { Skin } from '../lib/season';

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
vi.mock('../lib/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/storage')>()),
  requestPersistence: async () => true,
}));

import { initialState, useStore } from '../state/store';
import Onboarding from './Onboarding';

const XMAS_NOTE = '12월 1일~1월 6일에는 크리스마스 에디션이에요 · 설정에서 바꿀 수 있어요';
let root: Root | null = null;
let host: HTMLDivElement;

async function flush() {
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
}

function button(text: string): HTMLButtonElement {
  const el = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text);
  if (!el) throw new Error(`no button "${text}" in: ${host.textContent}`);
  return el;
}

async function click(text: string) {
  await act(async () => button(text).click());
  await flush();
}

async function type(value: string) {
  const input = host.querySelector<HTMLInputElement>('input.pn-input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/** Renders onboarding and walks to the egg step (환영 → 설치 → 목표 → 순서 → 소리 → 알). */
async function toPetStep(skin: Skin) {
  const s = initialState();
  s.settings.skin = skin;
  useStore.setState({ ...s, hydrated: false });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  const route: Route = { name: 'onboarding', params: {}, path: '/onboarding' } as Route;
  await act(async () =>
    root!.render(
      <StrictMode>
        <Onboarding route={route} />
      </StrictMode>,
    ),
  );
  await flush();
  await click('시작해 볼게요');
  for (let i = 0; i < 4; i++) await click('다음');
  expect(host.textContent).toContain('알을 하나 받았어요');
}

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

describe('Onboarding · 치즈냥이 알', () => {
  it('names the cat (default 치즈, never empty) before the last step', async () => {
    await toPetStep('default');
    expect(host.querySelector('.ob-dots')?.getAttribute('aria-label')).toBe('7단계 중 6단계');
    const input = host.querySelector<HTMLInputElement>('input.pn-input')!;
    expect(input.value).toBe('치즈');
    expect(host.textContent).not.toContain(XMAS_NOTE);

    // tapping the egg makes it hop, then it rocks idly again (the hop must not stick)
    const eggCls = () => host.querySelector('.ob-pet svg.pixel-pet')?.getAttribute('class') ?? '';
    await click('알 톡톡 두드리기');
    expect(eggCls()).toContain('pp-cheer');
    await act(async () => new Promise((r) => setTimeout(r, 700)));
    await flush();
    expect(eggCls()).toContain('pp-idle');
    expect(eggCls()).not.toContain('pp-cheer');

    await type('   ');
    await click('다음');
    expect(host.textContent).toContain('이름을 한 글자 이상 써 주세요.');
    expect(host.querySelector('input.pn-input')?.getAttribute('aria-invalid')).toBe('true');
    expect(useStore.getState().pet).toBeUndefined();

    await type('나비');
    expect(host.textContent).not.toContain('이름을 한 글자 이상 써 주세요.');
    await click('다음');
    expect(host.textContent).toContain('준비됐어요!');
    expect(useStore.getState().pet).toMatchObject({ name: '나비' });
    expect(useStore.getState().pet?.seenStage).toBeUndefined(); // still an egg

    await click('이전');
    expect(host.querySelector<HTMLInputElement>('input.pn-input')!.value).toBe('나비');
  });

  it('mentions the Christmas edition in one line when that skin is on', async () => {
    await toPetStep('christmas');
    expect(host.textContent).toContain(XMAS_NOTE);
    expect(host.querySelector('.ob-pet-stage')?.classList.contains('xm-pet-stage')).toBe(true);
  });
});
