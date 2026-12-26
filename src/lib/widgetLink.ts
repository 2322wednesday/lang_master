// The link between this app and the iPhone widget (docs/SPEC.md §3.22). A widget cannot read the storage of a Home
// Screen web app, so the app leaves its feed (lib/widgetFeed.ts) in one file of a secret gist in the learner's own
// GitHub account, and the widget reads that file. Off until the learner connects it in 설정 › 홈 화면 위젯.
//
// The token lives in a record of its own, not in the app state: it never gets into a backup, a request to Claude or
// the diagnostics, and no function here hands it out.
import { create } from 'zustand';
import { del, get, set } from 'idb-keyval';
import { stateKnown } from './storage';
import { EMPTY_FEED, type WidgetFeed } from './widgetFeed';

const KEY = 'lang-master:widget:v1';
const API = 'https://api.github.com';
/** the file that the widget reads: never rename it */
export const FEED_FILE = 'lang-master-streak.json';

/** Only gathers the changes of one moment: iOS may freeze an app that is left right after a lesson. */
const GATHER_MS = 30;
const RETRY_MS = 60_000;
const ANSWER_MS = 15_000;
/** saying goodbye should not keep the learner waiting */
const GOODBYE_MS = 5_000;

export type Problem =
  /** GitHub refuses the token: deleted, expired, or without the right to write gists */
  | 'auth'
  /** no such gist, or it belongs to another account */
  | 'gone'
  /** no connection */
  | 'offline'
  /** GitHub is down or asks us to wait */
  | 'busy';

export type ConnectError =
  | Problem
  | 'not-a-token'
  | 'not-a-code'
  /** this token does not show the file: the learner adds its code */
  | 'need-code'
  /** this phone did not keep the token */
  | 'storage';

interface Link {
  token: string;
  gist: string;
  /** the feed that arrived last, word for word */
  sent?: string;
  sentAt?: number;
  /** why the last one did not arrive, and what it said */
  problem?: Problem;
  failed?: string;
}

export interface WidgetLinkView {
  status: 'loading' | 'off' | 'on';
  sending: boolean;
  sentAt?: number;
  problem?: Problem;
}

export const useWidgetLink = create<WidgetLinkView>()(() => ({ status: 'loading', sending: false }));

let link: Link | null = null;
/** goes up with every disconnectWidget(): a connection that was still being made then is given up */
let cuts = 0;
/** a token that only lacks the code of the file. GitHub shows it once, so it outlives the settings screen (never stored) */
let waiting = '';
let read: (() => WidgetFeed) | null = null;
/** the feed of the newest attempt, whether it arrived or not */
let tried = '';
let timer: ReturnType<typeof setTimeout> | undefined;
let queue: Promise<unknown> = Promise.resolve();

/** Everything that is written to GitHub goes one after another: what was sent last is what the file says. */
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run);
  queue = next.catch(() => undefined);
  return next;
}

const show = () =>
  useWidgetLink.setState({ status: link ? 'on' : 'off', sending: false, sentAt: link?.sentAt, problem: link?.problem }, true);

/** The record on this phone; null = none, or a damaged one. */
async function stored(): Promise<Link | null> {
  const l = await get<Link>(KEY);
  return l && typeof l.token === 'string' && typeof l.gist === 'string' ? l : null;
}

/** false: not kept. iOS can lose the storage while the app is in the background, until the app is opened again. */
async function save(): Promise<boolean> {
  try {
    await set(KEY, link);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- GitHub

async function problemOf(res: Response): Promise<Problem> {
  if (res.status === 401) return 'auth';
  if (res.status === 404 || res.status === 410) return 'gone';
  if (res.status !== 403 || res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after')) return 'busy';
  // GitHub may name one of its limits in the text alone
  return /rate limit|abuse/i.test(await res.text().catch(() => '')) ? 'busy' : 'auth';
}

async function call<T>(
  token: string,
  method: 'GET' | 'PATCH',
  path: string,
  body?: unknown,
  limit = ANSWER_MS,
): Promise<{ ok: true; data: T | null } | { ok: false; problem: Problem }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, problem: 'offline' };
  const ctl = new AbortController();
  const stop = setTimeout(() => ctl.abort(), limit);
  try {
    const res = await fetch(API + path, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`, // no API version: a named one is switched off after some years, the default never
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      // the app is often closed right after a lesson: the request goes on without it
      keepalive: body !== undefined,
      signal: ctl.signal,
    });
    if (!res.ok) return { ok: false, problem: await problemOf(res) };
    if (method === 'GET') return { ok: true, data: (await res.json()) as T };
    void res.body?.cancel().catch(() => undefined); // the answer is the whole gist with its history: not needed
    return { ok: true, data: null };
  } catch {
    return { ok: false, problem: 'offline' };
  } finally {
    clearTimeout(stop);
  }
}

const write = (l: Pick<Link, 'token' | 'gist'>, content: string, limit?: number) =>
  call(l.token, 'PATCH', `/gists/${l.gist}`, { files: { [FEED_FILE]: { content } } }, limit);

interface GistRow {
  id?: string;
  public?: boolean;
  created_at?: string;
  files?: Record<string, unknown>;
}

/** The learner's secret gist with our file (the oldest one, should there be more); null = none that this token may see. */
async function findGist(token: string): Promise<{ ok: true; id: string | null } | { ok: false; problem: Problem }> {
  const found: GistRow[] = [];
  for (let page = 1; page <= 5; page++) {
    const r = await call<GistRow[]>(token, 'GET', `/gists?per_page=100&page=${page}`);
    if (!r.ok) return r;
    const rows = Array.isArray(r.data) ? r.data : [];
    found.push(...rows.filter((g) => typeof g.id === 'string' && g.public !== true && !!g.files && FEED_FILE in g.files));
    if (rows.length < 100) break;
  }
  found.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  return { ok: true, id: found[0]?.id ?? null };
}

// ---------------------------------------------------------------- sending

/** A refused token or a missing file: only the learner can mend that. */
export const needsLearner = (p: Problem | undefined) => p === 'auth' || p === 'gone';

/** Each run sends the state of its own moment, so the last one always wins. */
function push(force = false): Promise<boolean> {
  clearTimeout(timer);
  timer = undefined;
  return inTurn(() => pushNow(force)).catch(() => false);
}

async function pushNow(force: boolean): Promise<boolean> {
  const l = link;
  if (!l || !read || !stateKnown()) return false; // a start that could not read the record has no streak to tell
  const content = JSON.stringify(read());
  if (!force && !l.problem && l.sent === content) return true;
  if (!force && needsLearner(l.problem) && l.failed === content) return false; // again with the next news, not before
  tried = content;
  useWidgetLink.setState({ sending: true });
  let gist = l.gist;
  let r = await write(l, content);
  if (!r.ok && r.problem === 'gone') {
    const found = await findGist(l.token); // a file that was deleted and made anew has another address
    if (!found.ok && !needsLearner(found.problem)) r = found; // nobody knows yet whether it is gone: tried again like any other request
    if (found.ok && found.id && found.id !== gist && link === l) r = await write({ token: l.token, gist: (gist = found.id) }, content);
  }
  if (link !== l) return false; // disconnected, or connected anew, while it was on its way
  link = r.ok ? { token: l.token, gist, sent: content, sentAt: Date.now() } : { ...l, problem: r.problem, failed: content };
  show();
  void save(); // not kept: the next start sends it once more
  if (!r.ok && !needsLearner(r.problem)) later(RETRY_MS); // passes by itself
  return r.ok;
}

function later(ms: number): void {
  if (!link || timer) return;
  timer = setTimeout(() => void push(), ms);
}

/** The streak, the cat or the skin may have changed (cheap: nothing is sent when the feed is still the same). */
export function feedChanged(): void {
  if (!link || !read || JSON.stringify(read()) === tried) return; // no news: what did not arrive has its own timer
  soon();
}

function soon(): void {
  if (!link) return;
  clearTimeout(timer);
  timer = undefined;
  later(GATHER_MS);
}

let started = false;

/** Call once the app state is loaded. `feed` = what the widget should show now. */
export async function startWidgetLink(feed: () => WidgetFeed): Promise<void> {
  read = feed;
  if (started) return;
  started = true;
  const before = cuts;
  try {
    const saved = await stored();
    if (!link && cuts === before) link = saved; // cut meanwhile: this record is just being deleted
  } catch {
    /* storage unavailable: not connected */
  }
  show();
  void push(); // what a closed app or a dead spot kept back, and the new study day
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') soon();
    else if (timer !== undefined) void push(); // the app may be gone in a moment
  });
  window.addEventListener('online', soon);
}

// ---------------------------------------------------------------- 설정

/** A token of GitHub in a pasted text (fine-grained, or a classic one). */
export function tokenIn(text: string): string | null {
  return /\b(?:github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{20,})/.exec(text)?.[0] ?? null;
}

/** The id of a gist: alone, or as part of its address. */
export function codeIn(text: string): string | null {
  return /(?:^|[^0-9a-z])([0-9a-f]{20,40})(?![0-9a-z])/i.exec(text)?.[1]?.toLowerCase() ?? null;
}

type Connected = { ok: true } | { ok: false; error: ConnectError | 'cut' };

/**
 * Connects the widget with a token. The file is looked up with it; a token that may not list secret gists gets
 * 'need-code', and the learner adds the code of the gist. 'cut' = disconnectWidget() was called meanwhile, and wins.
 */
export async function connectWidget(tokenText: string, codeText?: string): Promise<Connected> {
  const token = tokenIn(tokenText);
  if (!token) return { ok: false, error: 'not-a-token' };
  const r = await connect(token, codeText);
  if (r.ok || r.error === 'auth' || r.error === 'cut') waiting = '';
  else if (waiting || r.error === 'need-code') waiting = token;
  return r;
}

async function connect(token: string, codeText?: string): Promise<Connected> {
  const before = cuts;
  let gist: string | null;
  if (codeText !== undefined) {
    gist = codeIn(codeText);
    if (!gist) return { ok: false, error: 'not-a-code' };
  } else {
    const found = await findGist(token);
    if (cuts !== before) return { ok: false, error: 'cut' };
    if (!found.ok) return { ok: false, error: found.problem };
    gist = found.id ?? (link?.problem === 'auth' ? link.gist : null); // in place of a refused token: still the same file
    if (!gist) return { ok: false, error: 'need-code' };
  }
  if (!read) return { ok: false, error: 'busy' };
  if (!stateKnown()) return { ok: false, error: 'storage' }; // see pushNow: the next start has the streak again
  const content = JSON.stringify(read());
  const to = { token, gist };
  const r = await inTurn(async () => {
    if (cuts !== before) return null;
    tried = content;
    const sent = await write(to, content);
    if (cuts === before) return sent;
    await write(to, JSON.stringify(EMPTY_FEED), GOODBYE_MS);
    return null;
  });
  if (!r) return { ok: false, error: 'cut' };
  if (!r.ok) return { ok: false, error: r.problem === 'gone' && codeText === undefined ? 'need-code' : r.problem };
  const old = link;
  link = { ...to, sent: content, sentAt: Date.now() };
  const kept = await save();
  if (cuts !== before) return { ok: false, error: 'cut' };
  if (!kept) link = old;
  show();
  if (!kept) return { ok: false, error: 'storage' };
  soon(); // what happened meanwhile
  return { ok: true };
}

/** The token that waits for its code ('' = none). */
export const waitingToken = () => waiting;

/** 지금 보내기: sends even when nothing changed. */
export function sendNow(): Promise<boolean> {
  return push(true);
}

/**
 * Forgets the token, then empties the file: `told` resolves to false when GitHub could not be told (no connection, or
 * a refused token). Rejects when this phone did not delete the token (see save): the widget is still connected then.
 */
export async function disconnectWidget(): Promise<{ told: Promise<boolean> }> {
  cuts += 1;
  waiting = '';
  let l = link;
  link = null; // first: a feed that is on its way must not store the token again
  // This start may not have been able to read the record: its file is emptied too. Read before the record is deleted.
  const unread = l ? null : stored().catch(() => null);
  try {
    await del(KEY);
  } catch (e) {
    link = l;
    show();
    throw e;
  }
  clearTimeout(timer);
  timer = undefined;
  tried = '';
  show();
  l ??= await unread;
  return { told: l ? empty(l) : Promise.resolve(true) };
}

const empty = (l: Link) =>
  inTurn(async () => {
    if (link?.gist === l.gist) return true; // connected anew meanwhile: the file is in use again
    const r = await write(l, JSON.stringify(EMPTY_FEED), GOODBYE_MS);
    return r.ok || r.problem === 'gone'; // deleted at GitHub: nothing is left there
  });

/** GitHub's page for a new token with everything filled in: only the right to write gists, no end date. */
export function newTokenUrl(now: number): string {
  const kst = new Date(now + 9 * 3_600_000).toISOString(); // GitHub takes a name only once: with the time, every token has its own
  const q = new URLSearchParams({
    name: `Lang Master widget ${kst.slice(0, 10)} ${kst.slice(11, 13)}${kst.slice(14, 16)}`,
    description: 'Lang Master: iPhone 위젯에 연속 학습 기록을 보내는 데만 써요.',
    expires_in: 'none',
    gists: 'write',
  });
  return `https://github.com/settings/personal-access-tokens/new?${q}`;
}
