// @vitest-environment jsdom
// The card on 오늘 about the recorded voices: when it is offered (and when never), the download on it, and closing it
// for good. Runs on the real clips.ts; the server and the storage are fakes (lib/media.fixture.ts).
import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../types/state';
import type { Route } from '../lib/router';
import { fakePhone, record, type FakeLine } from '../lib/media.fixture';

const PACKS: Record<string, FakeLine[]> = Object.fromEntries(
  ['en-app', 'en-c01', 'en-t01', 'en-t02', 'en-t03'].map((id) => [id, [{ text: `${id}: Fair enough.` }, { text: `${id}: Sounds good.` }]]),
);
const packs = () => phone.storage.files('lm-audio-packs').filter((f) => f.endsWith('.bin'));
const TITLE = '더 자연스러운 음성으로 바뀌었어요';

let phone: ReturnType<typeof fakePhone>;
let store: typeof import('../state/store').useStore;
let Today: typeof import('../screens/Today').default;
let root: Root | null = null;
let host: HTMLDivElement;

async function wait(ms = 0) {
  await act(async () => void (await new Promise((r) => setTimeout(r, ms))));
}
async function until(what: () => boolean) {
  for (const t0 = Date.now(); Date.now() - t0 < 4000 && !what(); ) await wait(5);
  expect(what()).toBe(true);
}

/** Starts the app (`xp` 0: nothing learned yet); visit() then opens 오늘. */
async function start({ xp = 180, settings = {}, packs = PACKS }: { xp?: number; settings?: Partial<Settings>; packs?: typeof PACKS } = {}) {
  vi.resetModules();
  phone = fakePhone(record(packs).files);
  const { initialState, useStore } = await import('../state/store');
  Today = (await import('../screens/Today')).default;
  store = useStore;
  const s = initialState();
  store.setState({
    ...s,
    settings: { ...s.settings, onboarded: true, skin: 'default', ...settings },
    stats: { ...s.stats, totalXp: xp },
    pet: { name: '치즈', createdAt: 1, hatchedAt: 1, seenStage: 1 },
    hydrated: false,
  });
}
async function visit() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <StrictMode>
        <Today route={{ name: 'today', params: {}, path: '/' } as Route} />
      </StrictMode>,
    ),
  );
}
async function leave() {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
}

const card = () => host.querySelector<HTMLElement>('.td-voice');
/** the card's text, the labels of its buttons, the bar, and what is read out */
const shows = () => {
  const c = card();
  if (!c) return null;
  const bar = c.querySelector('[role="progressbar"]');
  return {
    title: c.querySelector('.td-note-title')!.textContent,
    sub: c.querySelector('.td-note-sub')!.textContent,
    buttons: [...c.querySelectorAll('button')].map((b) => b.textContent),
    bar: bar && Number(bar.getAttribute('aria-valuenow')),
    said: c.querySelector('[role="status"]')!.textContent,
  };
};
const main = () => card()!.querySelector('button')!;
const tap = (b: HTMLButtonElement) =>
  act(async () => {
    b.focus();
    b.click();
  });
const later = () => tap([...card()!.querySelectorAll('button')].find((b) => b.textContent === '나중에')!);

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
});
beforeEach(() => localStorage.clear());
afterEach(async () => {
  await leave();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the card is offered', () => {
  it('once there are recordings that are not on the phone, above the day’s plan', async () => {
    await start();
    await visit();
    await until(() => !!card());
    expect(shows()).toEqual({ title: TITLE, sub: '모두 저장하면 오프라인에서도 들려요', buttons: ['모두 저장하기 · 0.1MB', '나중에'], bar: null, said: '' });
    expect(card()!.nextElementSibling?.textContent).toBe('오늘의 계획');
    expect(phone.server.asked()).toEqual([]); // nothing is fetched without being asked
  });

  it.each<[string, Parameters<typeof start>[0]]>([
    ['there are no recordings', { packs: {} }],
    ['nothing has been learned yet', { xp: 0 }],
    ['it was closed before', { settings: { audioCardSeen: true } }],
    ['the learner chose the device voice', { settings: { voiceMode: 'device' } }],
  ])('not when %s', async (_, how) => {
    await start(how);
    await visit();
    await wait(100);
    expect(card()).toBeNull();
    expect(host.textContent).not.toMatch(/음성/);
  });

  it('not without a connection, and not when everything is on the phone', async () => {
    await start();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await visit();
    await wait(100);
    expect(card()).toBeNull();
    await leave();
    vi.restoreAllMocks();
    const { downloadAll } = await import('../lib/clips');
    await act(async () => void (await downloadAll()));
    store.getState().setSettings({ audioCardSeen: false });
    await visit();
    await wait(100);
    expect(card()).toBeNull();
  });

  it('never late: the plan would jump away under the finger, so it waits for the next visit', async () => {
    await start();
    phone.server.state = 'hang';
    await visit();
    await wait(750);
    await act(async () => phone.server.release());
    await wait(100);
    expect(card()).toBeNull();
    await leave();
    await visit();
    expect(card()).not.toBeNull(); // at once
  });
});

describe('the download on the card', () => {
  it('모두 저장하기 → progress → saved → 확인, and it never comes back', async () => {
    await start();
    await visit();
    await until(() => !!card());
    const b = main();
    await tap(b);
    expect(shows()).toEqual({
      title: '음성을 저장하고 있어요',
      sub: expect.stringMatching(/^[\d.]+MB \/ 0\.1MB$/),
      buttons: ['취소'],
      bar: 0,
      said: '음성을 저장하고 있어요',
    });
    await tap(b); // the second tap of a double tap does not stop it
    await until(() => shows()!.title !== '음성을 저장하고 있어요');
    expect(shows()).toEqual({ title: '모든 음성이 저장됐어요', sub: '오프라인에서도 들려요', buttons: ['확인'], bar: 100, said: '모든 음성이 저장됐어요' });
    expect([main() === b, document.activeElement === b]).toEqual([true, true]);
    expect(packs()).toHaveLength(5);
    expect(store.getState().settings).toMatchObject({ audioOffline: true, audioCardSeen: true });
    await tap(b);
    expect(card()).toBeNull();
  });

  it('나중에 closes it for good', async () => {
    await start();
    await visit();
    await until(() => !!card());
    await later();
    expect(card()).toBeNull();
    expect(store.getState().settings).toMatchObject({ audioCardSeen: true, audioOffline: false });
    await leave();
    await visit();
    await wait(50);
    expect(card()).toBeNull();
  });

  it('a failure says why; 다시 시도 finishes it', async () => {
    await start();
    await visit();
    await until(() => !!card());
    const b = main();
    phone.server.state = 'down';
    await tap(b);
    await until(() => shows()!.title === TITLE);
    const why = '음성을 다 받지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';
    expect(shows()).toMatchObject({ sub: why, buttons: ['다시 시도 · 0.1MB', '나중에'], said: why });
    phone.server.state = 'up';
    await tap(b);
    await until(() => shows()!.title === '모든 음성이 저장됐어요');
    expect(document.activeElement).toBe(b);
  });

  it('취소 stops it; the card offers to go on', async () => {
    await start();
    await visit();
    await until(() => !!card());
    await tap(main());
    await until(() => packs().length >= 2);
    phone.server.state = 'hang';
    await wait(500);
    await tap(main());
    await until(() => shows()!.title === TITLE);
    expect(shows()).toMatchObject({ buttons: ['이어서 저장 · 0.1MB', '나중에'], said: '저장을 멈췄어요' });
    expect(store.getState().settings.audioOffline).toBe(false);
  });

  it('goes on while the learner is somewhere else; back on 오늘 it shows how far it is, and is gone once it is done', async () => {
    await start();
    await visit();
    await until(() => !!card());
    await tap(main());
    await until(() => packs().length >= 1);
    phone.server.state = 'hang';
    await leave();
    await wait(50);
    await visit();
    expect(shows()).toMatchObject({ title: '음성을 저장하고 있어요', buttons: ['취소'], said: '' });
    await leave();
    phone.server.release();
    await until(() => packs().length === 5);
    await wait(20);
    expect(store.getState().settings.audioCardSeen).toBe(true);
    await visit();
    await wait(50);
    expect(card()).toBeNull();
  });
});
