// @vitest-environment jsdom
// 설정 › 홈 화면 위젯, 설정 › 초기화, 오늘 and 진단 with the widget link behind them (lib/widgetLink.ts), against a stand-in
// for GitHub: what the learner reads and taps from the first look to the end of the connection.
import { StrictMode, act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeGitHub } from '../lib/github.fixture';

const idb = vi.hoisted(() => new Map<string, unknown>());
const phone = vi.hoisted(() => ({ lost: false })); // iOS has taken the storage away
vi.mock('idb-keyval', () => {
  const op = async (run: () => unknown) => {
    if (phone.lost) throw new DOMException('Connection to Indexed Database server lost. Refresh the page to try again', 'UnknownError');
    return run();
  };
  return {
    get: (k: string) => op(() => structuredClone(idb.get(k))),
    set: (k: string, v: unknown) => op(() => void idb.set(k, structuredClone(v))),
    del: (k: string) => op(() => void idb.delete(k)),
    keys: () => op(() => [...idb.keys()]),
  };
});

const LINK = 'lang-master:widget:v1';
let github: FakeGitHub;
let fx: typeof import('../lib/github.fixture');
let link: typeof import('../lib/widgetLink');
let store: typeof import('../state/store').useStore;
let clipboard: string | null;
let root: Root;
let host: HTMLDivElement;

async function wait(ms = 0) {
  await act(async () => void (await new Promise((r) => setTimeout(r, ms))));
}
async function until(what: () => unknown) {
  for (const t0 = Date.now(); Date.now() - t0 < 4000 && !what(); ) await wait(5);
  expect(what()).toBeTruthy();
}
async function render(node: ReactNode) {
  const { ConfirmHost } = await import('../components/common');
  const { ToastHost } = await import('../components/ui');
  await act(async () =>
    root.render(
      <StrictMode>
        {node}
        <ConfirmHost />
        <ToastHost />
      </StrictMode>,
    ),
  );
  await wait(20);
}
const text = () => document.body.textContent ?? '';
const button = (name: string) => [...document.querySelectorAll<HTMLElement>('button, a')].find((b) => b.textContent?.trim() === name);
async function tap(name: string) {
  const b = button(name);
  if (!b) throw new Error(`no button "${name}" in: ${text()}`);
  await act(async () => b.click());
  await wait(5);
}
async function type(field: string | HTMLInputElement, value: string) {
  const el = typeof field === 'string' ? document.querySelector<HTMLInputElement>(field)! : field;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const tokenField = () => document.querySelector<HTMLInputElement>('input[placeholder^="github_pat_"]');
const codeField = () => document.querySelector<HTMLInputElement>('input:not([placeholder])');
/** What iOS does with 붙여넣기 in the menu of a field, unless the app takes it over. */
async function pasteInto(el: HTMLInputElement, value: string) {
  const e = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: () => value } });
  await act(async () => void el.dispatchEvent(e));
  if (!e.defaultPrevented) await type(el, el.value + value);
}
/** The button of the question that is open now. */
async function confirm(name: string) {
  const b = [...document.querySelectorAll<HTMLButtonElement>('.sheet button')].find((x) => x.textContent === name)!;
  await act(async () => b.click());
  await wait(5);
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  idb.clear();
  phone.lost = false;
  vi.resetModules();
  clipboard = null;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { readText: async () => (clipboard === null ? Promise.reject(new Error('NotAllowedError')) : clipboard) },
  });
  fx = await import('../lib/github.fixture');
  link = await import('../lib/widgetLink');
  github = new fx.FakeGitHub();
  vi.stubGlobal('fetch', github.fetch);
  const { useStore, initialState } = await import('../state/store');
  const { buildFeed } = await import('../lib/widgetFeed');
  store = useStore;
  store.setState({ ...initialState(), hydrated: true });
  store.setState((s) => ({ settings: { ...s.settings, onboarded: true }, stats: { ...s.stats, streak: { ...s.stats.streak, current: 12, longest: 12 } } }));
  await link.startWidgetLink(() => buildFeed(store.getState()));
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function openSection() {
  const { WidgetSection } = await import('./WidgetSettings');
  await render(<WidgetSection />);
}
async function connected() {
  expect(await link.connectWidget(fx.TOKEN)).toEqual({ ok: true });
  await wait();
}

describe('설정 › 홈 화면 위젯', () => {
  it('says what is sent and where before anything is sent', async () => {
    await openSection();
    expect(text()).toContain('내 GitHub 계정의 파일 하나에 아래 내용만 적고');
    expect(text()).toContain('이름, XP, 배운 내용, 소개 글');
    const a = button('GitHub 열기') as HTMLAnchorElement;
    expect(a.href).toMatch(/^https:\/\/github\.com\/settings\/personal-access-tokens\/new\?.*gists=write/);
    expect(a.target).toBe('_blank');
    expect(a.rel).toContain('noopener');
    expect(button('연결하기')).toBeUndefined(); // nothing to send yet
    expect(github.calls).toEqual([]);
  });

  it('connects with one tap on 붙여넣고 연결하기', async () => {
    clipboard = `${fx.TOKEN}\n`;
    await openSection();
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('위젯과 연결됐어요'));
    expect(text()).toMatch(/마지막으로 보낸 때: 오늘 \d\d:\d\d/);
    expect(text()).toContain('위젯과 연결했어요'); // the toast
    expect(github.feed).toMatchObject({ v: 1, n: 12 });
    expect(tokenField()).toBeNull();
    expect(document.documentElement.outerHTML).not.toContain(fx.TOKEN);
  });

  it('connects with a token typed or pasted into the field', async () => {
    await openSection();
    await tap('붙여넣고 연결하기'); // refused by the browser
    expect(text()).toContain('아래 칸을 길게 눌러 붙여넣어 주세요');
    await type('input[placeholder^="github_pat_"]', fx.TOKEN);
    await tap('연결하기');
    await until(() => text().includes('위젯과 연결됐어요'));
  });

  it('does not show a wrong clipboard, and says what to copy', async () => {
    clipboard = '저녁에 살 것: 우유, 달걀';
    await openSection();
    await tap('붙여넣고 연결하기');
    await until(() => document.querySelector('[role="alert"]'));
    expect(document.querySelector('[role="alert"]')!.textContent).toContain("'github_pat_'로 시작하는");
    expect(document.documentElement.outerHTML).not.toContain('우유');
    expect(tokenField()!.value).toBe('');
    expect(github.calls).toEqual([]);
  });

  it('asks for the code of the file when the token does not show it', async () => {
    github.hidesSecret = true;
    clipboard = fx.TOKEN;
    await openSection();
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('위젯 코드를 복사해서 붙여넣어 주세요'));
    expect(tokenField()!.value).toBe(fx.TOKEN); // not to be fetched from GitHub again
    await type('input:not([placeholder])', 'd'.repeat(32));
    await tap('연결하기');
    await until(() => text().includes('위젯 코드가 맞는지'));
    await type('input:not([placeholder])', ''); // the field stays while the learner looks for the right one
    expect(codeField()).toBeTruthy();
    await type('input:not([placeholder])', fx.GIST);
    await tap('연결하기');
    await until(() => text().includes('위젯과 연결됐어요'));
    expect(github.feed.n).toBe(12);
  });

  it('still has the token when the learner comes back with the code, which goes in by the same button', async () => {
    github.hidesSecret = true;
    clipboard = fx.TOKEN;
    await openSection();
    await tap('붙여넣고 연결하기');
    await until(() => codeField());
    await render(null);
    expect(tokenField()).toBeNull();
    await openSection();
    expect(text()).toContain('위젯 코드를 복사해서 붙여넣어 주세요'); // what is still missing
    clipboard = 'a private note';
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('코드를 알아볼 수 없어요'));
    expect(codeField()!.value).toBe('');
    expect(tokenField()!.value).toBe(fx.TOKEN); // GitHub does not show it again
    clipboard = `위젯 코드: ${fx.GIST}`;
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('위젯과 연결됐어요'));
    expect(github.feed.n).toBe(12);
  });

  it.each([
    ['위젯 코드: ', ''],
    ['', '\n'],
    ['https://gist.github.com/someone/', ''],
  ])('takes the code before the token too: "%s…%s"', async (before, after) => {
    github.hidesSecret = true;
    clipboard = before + fx.GIST + after;
    await openSection();
    await tap('붙여넣고 연결하기'); // or iOS closed the app while the learner fetched the code: the token is forgotten then
    await until(() => text().includes('위젯 코드는 받았어요. 이제 토큰이 필요해요'));
    expect(codeField()!.value).toBe(fx.GIST);
    expect(github.calls).toEqual([]);
    clipboard = fx.TOKEN;
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('위젯과 연결됐어요'));
    expect(github.feed.n).toBe(12);
  });

  it('says what is missing after the code was pasted into the first field', async () => {
    github.hidesSecret = true;
    await openSection();
    await pasteInto(tokenField()!, fx.GIST);
    expect([tokenField()!.value, codeField()!.value]).toEqual(['', fx.GIST]);
    expect(text()).toContain('이제 토큰이 필요해요');
    await pasteInto(tokenField()!, fx.TOKEN);
    await tap('연결하기');
    await until(() => text().includes('위젯과 연결됐어요'));
  });

  it.each([
    'https://www.notion.so/Reading-list-1a2b3c4d5e6f708192a3b4c5d6e7f809',
    'https://github.com/someone/something/commit/0a1b2c3d4e5f60718293a4b5c6d7e8f901234567',
    '0a1b2c3d4e5f60718293a4b5c6d7e8f901234567',
  ])('takes nothing else for the code: %s', async (link) => {
    clipboard = link;
    await openSection();
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('토큰이 아닌 것 같아요'));
    expect(codeField()).toBeNull();
    clipboard = fx.TOKEN;
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('위젯과 연결됐어요'));
  });

  it('puts what is pasted into the wrong field into its own', async () => {
    github.hidesSecret = true;
    clipboard = fx.FOREIGN_TOKEN;
    await openSection();
    await tap('붙여넣고 연결하기');
    await until(() => codeField());
    await pasteInto(codeField()!, fx.TOKEN);
    expect([tokenField()!.value, codeField()!.value]).toEqual([fx.TOKEN, '']);
    await pasteInto(tokenField()!, `위젯 코드: ${fx.GIST}`);
    expect([tokenField()!.value, codeField()!.value]).toEqual([fx.TOKEN, fx.GIST]);
    await tap('연결하기');
    await until(() => text().includes('위젯과 연결됐어요'));
  });

  it('keeps the token when something else is pasted over it', async () => {
    github.hidesSecret = true;
    clipboard = fx.TOKEN;
    await openSection();
    await tap('붙여넣고 연결하기');
    await until(() => codeField());
    await type(tokenField()!, 'hello');
    await tap('연결하기');
    await until(() => text().includes('토큰이 아닌 것 같아요'));
    expect(tokenField()!.value).toBe(fx.TOKEN);
  });

  it.each([
    ['tells', { status: 401 } as const, '위젯과 연결하지 못했어요. 설정 › 홈 화면 위젯에서 다시 해 주세요'],
    ['tells', 'ok' as const, '위젯과 연결했어요'],
  ])('%s a learner who went on meanwhile how it ended: %o', async (_tells, mode, says) => {
    clipboard = fx.TOKEN;
    await openSection();
    github.mode = mode;
    github.hold();
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('연결하는 중'));
    await render(<p>오늘</p>);
    github.release();
    await until(() => document.querySelector('.toast')?.textContent?.includes(says));
  });

  it.each(['the button', 'the field'])('takes the right token after one of another account, by %s', async (by) => {
    clipboard = fx.FOREIGN_TOKEN;
    await openSection();
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('위젯 파일이 있는 계정의 토큰으로 바꿔 주세요'));
    if (by === 'the button') {
      clipboard = fx.TOKEN;
      await tap('붙여넣고 연결하기');
    } else {
      await pasteInto(tokenField()!, `${fx.TOKEN}\n`);
      expect(tokenField()!.value).toBe(fx.TOKEN); // in place of the other one, not behind it
      await tap('연결하기');
    }
    await until(() => text().includes('위젯과 연결됐어요'));
    expect(github.feed.n).toBe(12);
  });

  it('answers every wrong paste', async () => {
    clipboard = 'hello';
    await openSection();
    await tap('붙여넣고 연결하기');
    await until(() => document.querySelector('[role="alert"]'));
    const first = document.querySelector('[role="alert"]');
    await tap('붙여넣고 연결하기');
    await until(() => document.querySelector('[role="alert"]') !== first && document.querySelector('[role="alert"]'));
  });

  it('says so when the phone cannot keep or delete the token', async () => {
    clipboard = fx.TOKEN;
    phone.lost = true;
    await openSection();
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('토큰을 이 휴대폰에 저장하지 못했어요'));
    phone.lost = false;
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('위젯과 연결됐어요'));
    phone.lost = true;
    await tap('연결 끊기');
    await confirm('연결 끊기');
    await until(() => text().includes('연결을 끊지 못했어요'));
    expect(text()).toContain('위젯과 연결됐어요');
    expect(github.feed.n).toBe(12);
  });

  it('keeps a refused token in the field for a second look', async () => {
    const other = `github_pat_${'z'.repeat(60)}`;
    clipboard = other;
    await openSection();
    await tap('붙여넣고 연결하기');
    await until(() => text().includes('이 토큰을 받지 않았어요'));
    expect(tokenField()!.value).toBe(other);
    expect(idb.has(LINK)).toBe(false);
  });

  it('sends now, and disconnects after a question', async () => {
    await connected();
    await openSection();
    store.setState((s) => ({ stats: { ...s.stats, streak: { ...s.stats.streak, current: 13 } } }));
    await tap('지금 보내기');
    await until(() => text().includes('위젯에 보냈어요'));
    expect(github.feed.n).toBe(13);
    await tap('연결 끊기');
    expect(text()).toContain('위젯 연결을 끊을까요?');
    await tap('취소');
    expect(text()).toContain('위젯과 연결됐어요');
    await tap('연결 끊기');
    expect(text()).toContain('그것까지 없애려면 GitHub에서 토큰과 Gist를 지워 주세요');
    await confirm('연결 끊기');
    await until(() => text().includes('위젯 연결을 끊었어요'));
    expect(github.feed).toEqual({ v: 0 });
    expect(idb.has(LINK)).toBe(false);
    expect(button('GitHub 열기')).toBeTruthy();
  });

  it('shows the steps again when GitHub no longer takes the token', async () => {
    await connected();
    await openSection();
    github.mode = { status: 401 };
    await tap('지금 보내기');
    await until(() => text().includes('GitHub가 토큰을 더는 받지 않아요'));
    expect(text()).toContain('위젯이 멈춰 있어요');
    expect(text()).not.toMatch(/위젯과 연결됐어요|저절로 보내요/); // neither is true now
    expect(button('GitHub 열기')).toBeTruthy();
    github.mode = 'ok';
    clipboard = fx.TOKEN;
    await tap('붙여넣고 연결하기');
    await until(() => !text().includes('더는 받지 않아요'));
    expect(text()).toContain('위젯과 연결됐어요');
    expect(button('GitHub 열기')).toBeUndefined();
  });

  it('leads out of a deleted file: made anew, then 지금 보내기', async () => {
    await connected();
    await openSection();
    github.mode = { status: 404 };
    await tap('지금 보내기');
    await until(() => text().includes('GitHub에서 위젯 파일을 찾지 못했어요'));
    expect(button('GitHub 열기')).toBeTruthy(); // for a token that does not see the new file
    github.mode = 'ok';
    github.renew('f'.repeat(32));
    await tap('지금 보내기');
    await until(() => text().includes('위젯과 연결됐어요'));
    expect(github.gists[1].files[link.FEED_FILE]).toContain('"n":12');
  });

  it('is calm about a missing connection', async () => {
    await connected();
    await openSection();
    github.mode = 'down';
    await tap('지금 보내기');
    await until(() => text().includes('연결되면 저절로 보내요'));
    expect(button('GitHub 열기')).toBeUndefined();
    expect(document.querySelector('.me-note.warn')).toBeNull();
  });
});

describe('around it', () => {
  it('leaves the token out of the backup, the state and the diagnostics', async () => {
    await connected();
    const { buildBackup } = await import('./backup');
    const { collectDiagnostics, formatDiagnostics } = await import('./diagnostics');
    const { exportRevlog } = await import('../lib/revlog');
    const { json } = buildBackup(store.getState().snapshot(), await exportRevlog(), '1');
    const diag = formatDiagnostics(await collectDiagnostics(), Date.now());
    for (const out of [json, diag, JSON.stringify(store.getState())]) {
      expect(out).not.toContain('github_pat_');
      expect(out).not.toContain(fx.GIST);
    }
    expect(diag).toMatch(/홈 화면 위젯: 연결됨 · 마지막 전송 \d{4}-\d\d-\d\d \d\d:\d\d KST · 문제 없음/);
    expect(json).toContain('"current":12');
  });

  it('deletes the token with 모든 기록 지우기', async () => {
    await connected();
    const { default: Settings } = await import('../screens/Settings');
    await render(<Settings route={{ name: 'settings', params: {} } as never} />);
    expect(text()).toContain('위젯에 보여 줄 연속 기록과 치즈냥이 단계, 스킨만 내 GitHub 파일로 보내요');
    await tap('모든 기록 지우기');
    expect(text()).toContain('홈 화면 위젯과의 연결도 끊겨요. GitHub에는 토큰과 파일의 예전 내용이 남으니');
    await tap('다음');
    await wait(520); // see the next test
    await tap('모두 지우기');
    await until(() => !idb.has(LINK));
    await until(() => github.feed.v === 0);
    expect(link.useWidgetLink.getState().status).toBe('off');
    expect(store.getState().stats.streak.current).toBe(0);
    expect(text()).not.toContain('비우지 못해서');
  });

  it('deletes nothing after a double tap on 다음', async () => {
    const { default: Settings } = await import('../screens/Settings');
    await render(<Settings route={{ name: 'settings', params: {} } as never} />);
    await tap('모든 기록 지우기');
    await tap('다음');
    await tap('모두 지우기'); // it stands where 다음 was
    await wait(50);
    expect(store.getState().stats.streak.current).toBe(12);
    expect(text()).toContain('정말 지울까요?'); // asked again
    await wait(520);
    await tap('그만두기');
    expect(text()).not.toContain('정말 지울까요?');
    expect(store.getState().stats.streak.current).toBe(12);
  });

  it.each([
    ['says that the old streak may stay on GitHub without a connection', () => (github.mode = 'down'), 0, '예전 연속 기록이 남아 있을 수 있어요'],
    ['deletes nothing when the phone refuses, and says so', () => (phone.lost = true), 12, '지우지 못했어요. 앱을 다시 열고'],
  ])('모든 기록 지우기 %s', async (_name, trouble, streak, says) => {
    await connected();
    const { default: Settings } = await import('../screens/Settings');
    await render(<Settings route={{ name: 'settings', params: {} } as never} />);
    trouble();
    await tap('모든 기록 지우기');
    await tap('다음');
    await wait(520);
    await tap('모두 지우기');
    await until(() => text().includes(says));
    expect(store.getState().stats.streak.current).toBe(streak);
    expect(idb.has(LINK)).toBe(streak > 0);
  });

  it('tells on 오늘 when only the learner can mend it', async () => {
    const { default: Today } = await import('../screens/Today');
    await connected();
    await render(<Today route={{ name: 'today', params: {} } as never} />);
    expect(text()).not.toContain('위젯이 멈춰 있어요');
    github.mode = 'down';
    await act(async () => void (await link.sendNow()));
    expect(text()).not.toContain('위젯이 멈춰 있어요');
    github.mode = { status: 401 };
    await act(async () => void (await link.sendNow()));
    expect(text()).toContain('위젯이 멈춰 있어요');
    expect(document.querySelector<HTMLAnchorElement>('a[href="#/settings?section=widget"]')).toBeTruthy();
  });
});
