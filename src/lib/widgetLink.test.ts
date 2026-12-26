// The link to the iPhone widget, run against a stand-in for GitHub (github.fixture.ts): what is sent and when, what
// happens without a connection, with a dead token or with a phone that lost its storage, and where the token stays.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WidgetFeed } from './widgetFeed';

const idb = vi.hoisted(() => new Map<string, unknown>());
/** 'lost' = every call fails, 'silent' = none is ever answered, 'slow' = done at once, but answered after 3 s */
const phone = vi.hoisted(() => ({ storage: 'ok' as 'ok' | 'lost' | 'silent' | 'slow' }));
vi.mock('idb-keyval', () => {
  const op = async (run: () => unknown) => {
    if (phone.storage === 'silent') await new Promise(() => undefined);
    if (phone.storage === 'lost') throw new DOMException('Connection to Indexed Database server lost. Refresh the page to try again', 'UnknownError');
    const out = run();
    if (phone.storage === 'slow') await new Promise((r) => setTimeout(r, 3000));
    return out;
  };
  return {
    get: (k: string) => op(() => structuredClone(idb.get(k))),
    set: (k: string, v: unknown) => op(() => void idb.set(k, structuredClone(v))),
    del: (k: string) => op(() => void idb.delete(k)),
  };
});

type Module = typeof import('./widgetLink');
type Fake = import('./github.fixture').FakeGitHub;
let link: Module;
let fx: typeof import('./github.fixture');
let github: Fake;
let feed: WidgetFeed;
let online: boolean;
let visibility: DocumentVisibilityState;

const KEY = 'lang-master:widget:v1';
const GIST_ID = '0123456789abcdef0123456789abcdef';
const saved = () => idb.get(KEY) as Record<string, unknown> | undefined;
const view = () => link.useWidgetLink.getState();
const go = (ms = 1000) => vi.advanceTimersByTimeAsync(ms);

/** One lesson more. */
function study(n = feed.n + 1) {
  feed = { ...feed, n, best: Math.max(feed.best, n) };
  link.feedChanged();
}

/** What the running app has put on the page (see open). */
const listeners: (() => void)[] = [];
function listen(target: Document | Window) {
  const add = target.addEventListener.bind(target);
  vi.spyOn(target, 'addEventListener').mockImplementation((type: string, fn: EventListenerOrEventListenerObject) => {
    listeners.push(() => target.removeEventListener(type, fn));
    add(type, fn);
  });
}

/** Closes the app: nothing in memory, the same phone and the same GitHub account. */
async function close() {
  vi.clearAllTimers();
  for (const off of listeners.splice(0)) off();
  vi.resetModules();
  link = await import('./widgetLink');
  fx = await import('./github.fixture');
  github ??= new fx.FakeGitHub();
  vi.stubGlobal('fetch', github.fetch);
}

/** Closes the app and opens it again. */
async function open() {
  await close();
  await link.startWidgetLink(() => feed);
  await go();
}

function show(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-26T12:00:00+09:00') });
  idb.clear();
  phone.storage = 'ok';
  github = undefined as unknown as Fake;
  online = true;
  visibility = 'visible';
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  listen(document);
  listen(window);
  feed = { v: 1, day: '2026-12-26', n: 4, best: 6, last: '2026-12-25', fr: 1, log: '0'.repeat(42), pet: 1, skin: 'x' };
  await open();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('connecting', () => {
  it('asks GitHub nothing before the learner connects', async () => {
    study();
    show('hidden');
    show('visible');
    await go(120_000);
    expect(view()).toEqual({ status: 'off', sending: false, sentAt: undefined, problem: undefined });
    expect(github.calls).toEqual([]);
  });

  it('finds the file with the token and sends the streak at once', async () => {
    expect(await link.connectWidget(`  ${fx.TOKEN}\n`)).toEqual({ ok: true });
    expect(github.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /gists?per_page=100&page=1', `PATCH /gists/${fx.GIST}`]);
    expect(github.feed).toEqual(feed);
    expect(view()).toEqual({ status: 'on', sending: false, sentAt: Date.now(), problem: undefined });
    expect(github.gists[0].files).toEqual({ 'notes.md': 'hello' }); // the learner's other gists stay as they are
    expect(Object.keys(github.gists[1].files)).toEqual([link.FEED_FILE]);
  });

  it('sends the token to GitHub only, in the header that is made for it', async () => {
    await link.connectWidget(fx.TOKEN);
    for (const c of github.calls) {
      expect(c.headers.get('Authorization')).toBe(`Bearer ${fx.TOKEN}`);
      expect(c.path).not.toContain(fx.TOKEN);
      expect(String(c.init.body ?? '')).not.toContain(fx.TOKEN);
      expect(c.init).toMatchObject({ cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    }
    expect(github.writes[0].init.keepalive).toBe(true);
  });

  it('keeps the token in a record of its own, and shows it to no screen', async () => {
    await link.connectWidget(fx.TOKEN);
    expect([...idb.keys()]).toEqual([KEY]);
    expect(saved()).toMatchObject({ token: fx.TOKEN, gist: fx.GIST });
    expect(JSON.stringify(view())).not.toContain('github_pat_');
  });

  it('looks through all pages of a long list and takes the oldest file', async () => {
    const other = Array.from({ length: 130 }, (_, i) => ({ id: `${i}`.padStart(32, 'b'), created_at: '2026-06-01T00:00:00Z', files: { [`${i}.md`]: '' } }));
    const copy = { id: 'c'.repeat(32), created_at: '2026-12-27T00:00:00Z', files: { [link.FEED_FILE]: 'copy' } };
    github.gists = [copy, ...other, ...github.gists];
    expect(await link.connectWidget(fx.TOKEN)).toEqual({ ok: true });
    expect(github.feed.n).toBe(4);
    expect(github.gists[0].files[link.FEED_FILE]).toBe('copy');
  });

  it('leaves a public gist alone, also an older one with the same file', async () => {
    const open = { id: 'e'.repeat(32), public: true, created_at: '2026-01-01T00:00:00Z', files: { [link.FEED_FILE]: 'public' } };
    github.gists.unshift(open);
    expect(await link.connectWidget(fx.TOKEN)).toEqual({ ok: true });
    expect(github.feed.n).toBe(4);
    expect(open.files[link.FEED_FILE]).toBe('public');
  });

  it('asks for the code when the token may not see secret gists, and takes a code or an address', async () => {
    github.hidesSecret = true;
    expect(await link.connectWidget(fx.TOKEN)).toEqual({ ok: false, error: 'need-code' });
    expect(view().status).toBe('off');
    expect(await link.connectWidget(fx.TOKEN, 'hello')).toEqual({ ok: false, error: 'not-a-code' });
    expect(await link.connectWidget(fx.TOKEN, 'd'.repeat(32))).toEqual({ ok: false, error: 'gone' });
    expect(link.waitingToken()).toBe(fx.TOKEN); // GitHub shows it once: the settings screen may be left to fetch the code
    expect(await link.connectWidget(fx.TOKEN, `https://gist.github.com/someone/${fx.GIST}`)).toEqual({ ok: true });
    expect(link.waitingToken()).toBe('');
    expect(github.feed).toEqual(feed);
  });

  it('sends what was studied while it was still connecting', async () => {
    github.hold();
    const connecting = link.connectWidget(fx.TOKEN);
    await go(10);
    github.release();
    github.hold(); // now the file is being written
    await go(10);
    study(5);
    github.release();
    expect(await connecting).toEqual({ ok: true });
    await go(50);
    expect(github.writes.map((c) => (JSON.parse(c.content!) as WidgetFeed).n)).toEqual([4, 5]);
  });

  it('does not call it connected when the phone did not keep the token', async () => {
    phone.storage = 'lost';
    expect(await link.connectWidget(fx.TOKEN)).toEqual({ ok: false, error: 'storage' });
    expect(view().status).toBe('off');
    phone.storage = 'ok';
    expect(await link.connectWidget(fx.TOKEN)).toEqual({ ok: true });
  });

  it.each([
    ['a word', 'hello', 'not-a-token'],
    ['nothing', '', 'not-a-token'],
    ['a dead token', `github_pat_${'a'.repeat(40)}`, 'auth'],
  ])('refuses %s', async (_name, text, error) => {
    expect(await link.connectWidget(text)).toEqual({ ok: false, error });
    expect(view().status).toBe('off');
    expect(idb.size).toBe(0);
  });

  it.each([
    [{ status: 403 }, 'auth'],
    [{ status: 403, headers: { 'x-ratelimit-remaining': '0' } }, 'busy'],
    [{ status: 403, headers: { 'retry-after': '60' } }, 'busy'],
    [{ status: 403, body: '{"message":"You have exceeded a secondary rate limit."}' }, 'busy'],
    [{ status: 403, body: '{"message":"Resource not accessible by personal access token"}' }, 'auth'],
    [{ status: 404 }, 'gone'],
    [{ status: 429 }, 'busy'],
    [{ status: 502 }, 'busy'],
    ['down' as const, 'offline'],
  ])('says what is wrong: %o → %s', async (mode, error) => {
    github.mode = mode;
    expect(await link.connectWidget(fx.TOKEN)).toEqual({ ok: false, error });
    expect(idb.size).toBe(0);
  });

  it('does not wait for ever', async () => {
    github.fetch.mockImplementation((_url, init) => new Promise((_ok, no) => init!.signal!.addEventListener('abort', () => no(new DOMException('', 'AbortError')))));
    const answer = link.connectWidget(fx.TOKEN);
    await go(15_000);
    expect(await answer).toEqual({ ok: false, error: 'offline' });
  });
});

describe('sending', () => {
  beforeEach(async () => {
    await link.connectWidget(fx.TOKEN);
    github.calls.length = 0;
  });

  it('sends a finished lesson right away, once', async () => {
    study(5);
    link.feedChanged();
    link.feedChanged();
    await go(50);
    expect(github.writes).toHaveLength(1);
    expect(github.feed.n).toBe(5);
    expect(view().sentAt).toBe(Date.now() - 20); // 30 ms to gather
  });

  it('sends nothing when nothing changed', async () => {
    link.feedChanged();
    show('visible');
    await go(600_000);
    expect(github.calls).toEqual([]);
  });

  it('is up to date again after the app was closed', async () => {
    feed = { ...feed, n: 5, day: '2026-12-27' };
    await open();
    expect(view().status).toBe('on');
    expect(github.feed).toEqual(feed);
    expect(github.writes).toHaveLength(1);
    await open();
    expect(github.writes).toHaveLength(1);
  });

  it('does not wait when the learner leaves', async () => {
    study(5);
    show('hidden');
    await go(0);
    expect(github.feed.n).toBe(5);
  });

  it('sends one after another, and the last one stays', async () => {
    github.hold();
    study(5);
    await go(50);
    study(6);
    await go(50);
    expect(github.writes).toHaveLength(1); // the second waits for the first
    github.release();
    await go(50);
    expect(github.writes.map((c) => (JSON.parse(c.content!) as WidgetFeed).n)).toEqual([5, 6]);
    expect(github.feed.n).toBe(6);
  });

  it('keeps it for later without a connection, and sends it when there is one', async () => {
    online = false;
    study(5);
    await go(50);
    expect(github.calls).toEqual([]);
    expect(view()).toMatchObject({ status: 'on', problem: 'offline' });
    online = true;
    window.dispatchEvent(new Event('online'));
    await go(50);
    expect(github.feed.n).toBe(5);
    expect(view().problem).toBeUndefined();
  });

  it('tries again by itself after a minute', async () => {
    github.mode = 'down';
    study(5);
    await go(50);
    expect(github.writes).toHaveLength(1);
    await go(59_000);
    expect(github.writes).toHaveLength(1);
    github.mode = 'ok';
    await go(2000);
    expect(github.feed.n).toBe(5);
    await go(600_000);
    expect(github.writes).toHaveLength(2);
  });

  it('remembers over a restart that something did not arrive', async () => {
    github.mode = 'down';
    study(5);
    await go(50);
    expect(saved()).toMatchObject({ problem: 'offline' });
    github.mode = 'ok';
    await open();
    expect(github.feed.n).toBe(5);
    expect(saved()).not.toHaveProperty('problem');
    expect(saved()).not.toHaveProperty('failed');
  });

  it.each([
    [401, 'auth'],
    [404, 'gone'],
  ])('leaves GitHub alone after a %i until there is news', async (status, problem) => {
    github.mode = { status };
    study(5);
    await go(50);
    expect(view().problem).toBe(problem);
    expect(link.needsLearner(view().problem)).toBe(true);
    for (let i = 0; i < 5; i++) {
      show('hidden');
      show('visible');
      link.feedChanged();
      await go(120_000);
    }
    await open();
    expect(github.writes).toHaveLength(1);
    study(6);
    await go(50);
    expect(github.writes).toHaveLength(2); // once more, should it have been a slip of GitHub's
    github.mode = 'ok';
    expect(await link.sendNow()).toBe(true);
    expect(github.feed.n).toBe(6);
    expect(view().problem).toBeUndefined();
  });

  it('sends on request even when nothing changed', async () => {
    expect(await link.sendNow()).toBe(true);
    expect(github.writes).toHaveLength(1);
    github.mode = 'down';
    expect(await link.sendNow()).toBe(false);
  });

  it('does not ask a busy GitHub again with every change in the app', async () => {
    const typing = async () => {
      for (let i = 0; i < 20; i++) {
        link.feedChanged(); // 나를 소개하기 saves every letter
        await go(100);
      }
    };
    github.mode = { status: 429 };
    study(5);
    await go(50);
    await typing();
    expect(github.writes).toHaveLength(1);
    await go(60_000);
    expect(github.writes).toHaveLength(2); // its own second try
    github.hold();
    study(6);
    await go(50);
    await typing(); // also while the answer is on its way
    github.release();
    await go(50);
    expect(github.writes).toHaveLength(3);
    github.mode = 'ok';
    study(7);
    await go(50);
    expect(github.feed.n).toBe(7); // news goes out at once
  });

  it('tells nothing when this start could not read the streak', async () => {
    await close();
    phone.storage = 'lost';
    await (await import('./storage')).loadState();
    phone.storage = 'ok';
    const known = feed;
    feed = { ...feed, n: 0, best: 0, last: '' }; // the app knows no better
    await link.startWidgetLink(() => feed);
    await go();
    expect(view().status).toBe('on');
    study(1);
    await go(120_000);
    expect(await link.sendNow()).toBe(false);
    expect(await link.connectWidget(fx.TOKEN)).toEqual({ ok: false, error: 'storage' }); // "open the app anew"
    expect(github.writes).toEqual([]);
    expect(github.feed).toEqual(known);
    expect(await (await link.disconnectWidget()).told).toBe(true); // 모든 기록 지우기 works in such a start too
    expect(github.feed).toEqual({ v: 0 });
  });

  it('does not wait for a storage that never answers', async () => {
    phone.storage = 'silent';
    study(5);
    await go(50);
    study(6);
    await go(50);
    expect(github.feed.n).toBe(6);
  });

  it('finds the file again that was deleted and made anew', async () => {
    const id = 'f'.repeat(32);
    github.mode = { status: 404 };
    study(5);
    await go(50);
    expect(view().problem).toBe('gone');
    github.mode = 'ok';
    github.renew(id);
    expect(await link.sendNow()).toBe(true);
    expect(JSON.parse(github.gists[1].files[link.FEED_FILE])).toEqual(feed);
    expect(view()).toMatchObject({ status: 'on', problem: undefined });
    expect(saved()).toMatchObject({ gist: id });
    study(6);
    await go(50);
    expect(github.writes.at(-1)!.path).toBe(`/gists/${id}`);
  });

  it.each([
    ['is not answered', () => Promise.reject(new TypeError('Load failed')), 'offline'],
    ['meets a busy GitHub', () => Promise.resolve(new Response('', { status: 503 })), 'busy'],
  ])('looks for a file that was made anew once more when the search %s', async (_name, answer, problem) => {
    const id = 'f'.repeat(32);
    github.renew(id);
    github.fetch.mockImplementationOnce(github.fetch.getMockImplementation()!).mockImplementationOnce(answer);
    study(5);
    await go(50);
    expect(github.calls.map((c) => c.method)).toEqual(['PATCH']); // and the search, which did not get through
    expect(view().problem).toBe(problem); // nobody knows yet whether the file is gone: nothing to do for the learner
    await go(60_000);
    expect(view().problem).toBeUndefined();
    expect(saved()).toMatchObject({ gist: id });
  });
});

describe('a new token in place of a dead one', () => {
  beforeEach(async () => {
    await link.connectWidget(fx.TOKEN);
    github.mode = { status: 401 };
    study(5);
    await go(50);
    expect(view().problem).toBe('auth');
    github.mode = 'ok';
  });

  it.each([false, true])('connects at once (it hides secret gists: %s)', async (hides) => {
    github.hidesSecret = hides; // the app still knows the file
    expect(await link.connectWidget(fx.TOKEN)).toEqual({ ok: true });
    expect(view()).toMatchObject({ status: 'on', problem: undefined });
    expect(github.feed.n).toBe(5);
  });

  it('asks for the code when it belongs to another account', async () => {
    expect(await link.connectWidget(fx.FOREIGN_TOKEN)).toEqual({ ok: false, error: 'need-code' });
    expect(view()).toMatchObject({ status: 'on', problem: 'auth' });
  });

  it('is not used when the phone did not keep it', async () => {
    phone.storage = 'lost';
    expect(await link.connectWidget(fx.TOKEN)).toEqual({ ok: false, error: 'storage' });
    expect(view()).toMatchObject({ status: 'on', problem: 'auth' });
  });
});

describe('disconnecting', () => {
  beforeEach(async () => {
    await link.connectWidget(fx.TOKEN);
  });

  it('forgets the token and empties the file', async () => {
    expect(await (await link.disconnectWidget()).told).toBe(true);
    expect(github.feed).toEqual({ v: 0 });
    expect(idb.size).toBe(0);
    expect(view().status).toBe('off');
    const n = github.calls.length;
    study();
    show('hidden');
    show('visible');
    await go(120_000);
    expect(github.calls).toHaveLength(n);
  });

  it('empties the file last, also when a lesson is still on its way', async () => {
    github.hold();
    study(5);
    await go(50);
    const { told } = await link.disconnectWidget();
    expect(idb.size).toBe(0); // the token is gone before GitHub has answered
    github.release();
    expect(await told).toBe(true);
    expect(github.feed).toEqual({ v: 0 });
    expect(idb.size).toBe(0);
    expect(view()).toMatchObject({ status: 'off', sending: false });
  });

  it('forgets the token without a connection too', async () => {
    online = false;
    expect(await (await link.disconnectWidget()).told).toBe(false);
    expect(idb.size).toBe(0);
    online = true;
    await open();
    expect(view().status).toBe('off');
  });

  it('stays connected, and says so, when the phone does not delete the token', async () => {
    phone.storage = 'lost';
    await expect(link.disconnectWidget()).rejects.toThrow('lost');
    expect(view().status).toBe('on');
    phone.storage = 'ok';
    study(5);
    await go(50);
    expect(github.feed.n).toBe(5); // the file and the next start agree with that
    await link.disconnectWidget();
    expect(idb.size).toBe(0);
  });

  it('deletes a token that this start could not read', async () => {
    phone.storage = 'lost';
    await open();
    expect(view().status).toBe('off');
    phone.storage = 'ok';
    expect(await (await link.disconnectWidget()).told).toBe(true);
    expect(idb.size).toBe(0);
    expect(github.feed).toEqual({ v: 0 });
  });

  it('wins over a start that is still reading the token', async () => {
    await close();
    phone.storage = 'slow';
    const starting = link.startWidgetLink(() => feed);
    phone.storage = 'ok';
    const { told } = await link.disconnectWidget();
    await go(5000);
    await starting;
    expect(await told).toBe(true);
    expect(view().status).toBe('off');
    expect(idb.size).toBe(0);
    expect(github.feed).toEqual({ v: 0 });
  });

  it.each([
    [404, true], // the learner has deleted the gist: nothing is left there
    [401, false],
    [503, false],
  ])('knows whether the old streak may still be there: %i → %s', async (status, told) => {
    github.mode = { status };
    expect(await (await link.disconnectWidget()).told).toBe(told);
    expect(idb.size).toBe(0);
  });

  it.each([
    ['looks for the file', 1],
    ['writes the file', 2],
  ])('wins over a connection that still %s', async (_step, request) => {
    await (await link.disconnectWidget()).told;
    github.calls.length = 0;
    github.hold();
    const connecting = link.connectWidget(fx.TOKEN);
    await go(10);
    if (request === 2) {
      github.release();
      github.hold();
      await go(10);
    }
    expect(github.calls).toHaveLength(request);
    await link.disconnectWidget();
    github.release();
    expect(await connecting).toEqual({ ok: false, error: 'cut' });
    await go();
    expect(view().status).toBe('off');
    expect(idb.size).toBe(0);
    expect(github.feed).toEqual({ v: 0 });
  });

  it('leaves a connection alone that was started after it', async () => {
    github.hold();
    const { told } = await link.disconnectWidget();
    const connecting = link.connectWidget(fx.TOKEN);
    await go(10);
    github.release();
    expect(await told).toBe(true);
    expect(await connecting).toEqual({ ok: true });
    expect(github.feed).toEqual(feed);
  });

  it('leaves a connection alone that was made while the phone was still deleting the old token', async () => {
    phone.storage = 'slow';
    const leaving = link.disconnectWidget();
    phone.storage = 'ok';
    expect(await link.connectWidget(fx.TOKEN)).toEqual({ ok: true });
    await go(5000);
    expect(await (await leaving).told).toBe(true);
    expect(github.feed).toEqual(feed);
    expect(view().status).toBe('on');
    expect(saved()).toMatchObject({ token: fx.TOKEN });
  });

  it('forgets a token that was waiting for its code', async () => {
    github.hidesSecret = true;
    await link.connectWidget(fx.TOKEN);
    expect(link.waitingToken()).toBe(fx.TOKEN);
    await link.disconnectWidget();
    expect(link.waitingToken()).toBe('');
    github.hold();
    const connecting = link.connectWidget(fx.TOKEN);
    await go(10);
    await link.disconnectWidget();
    github.release(); // only now GitHub says that it does not see the file
    expect(await connecting).toEqual({ ok: false, error: 'cut' });
    expect(link.waitingToken()).toBe('');
  });
});

describe('pasted text', () => {
  it('finds the token in it', () => {
    expect(link.tokenIn(`token: ${fx.TOKEN} (copied)`)).toBe(fx.TOKEN);
    expect(link.tokenIn(`ghp_${'A1b2'.repeat(9)}`)).toBe(`ghp_${'A1b2'.repeat(9)}`);
    expect(link.tokenIn('github_pat_short')).toBeNull();
    expect(link.tokenIn('')).toBeNull();
  });

  it('finds the code of a gist, never the version in its raw address', () => {
    const raw = `https://gist.githubusercontent.com/someone/${GIST_ID}/raw/${'e'.repeat(40)}/${link.FEED_FILE}`;
    expect(link.codeIn(raw)).toBe(GIST_ID);
    expect(link.codeIn(` ${GIST_ID.toUpperCase()} `)).toBe(GIST_ID);
    expect(link.codeIn('lang-master-streak.json')).toBeNull();
  });
});

describe("GitHub's page for a new token", () => {
  it('is filled in with the one right that is needed', () => {
    const url = new URL(link.newTokenUrl(Date.parse('2026-12-26T13:02:56+09:00')));
    expect(url.origin + url.pathname).toBe('https://github.com/settings/personal-access-tokens/new');
    const q = Object.fromEntries(url.searchParams);
    expect(Object.keys(q).sort()).toEqual(['description', 'expires_in', 'gists', 'name']);
    expect(q).toMatchObject({ gists: 'write', expires_in: 'none', name: 'Lang Master widget 2026-12-26 1302' });
    expect(q.name.length).toBeLessThanOrEqual(40);
  });
});
