// Test helper: the part of GitHub's REST API that the widget link uses (lib/widgetLink.ts), with one account's gists.
import { vi } from 'vitest';
import { FEED_FILE } from './widgetLink';

export const TOKEN = `github_pat_${'11ABCDEFG0'.repeat(2)}_${'x'.repeat(59)}`;
/** a good token of another account, which has no gists */
export const FOREIGN_TOKEN = TOKEN.replaceAll('x', 'y');
export const GIST = '0123456789abcdef0123456789abcdef';

interface Gist {
  id: string;
  public?: boolean;
  created_at: string;
  files: Record<string, string>;
}

export interface Call {
  method: string;
  path: string;
  headers: Headers;
  init: RequestInit;
  /** what the file should say after this call */
  content?: string;
}

export class FakeGitHub {
  gists: Gist[] = [
    { id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', created_at: '2026-01-02T00:00:00Z', files: { 'notes.md': 'hello' } },
    { id: GIST, created_at: '2026-12-26T03:00:00Z', files: { [FEED_FILE]: '{"v":0}' } },
  ];
  calls: Call[] = [];
  /** a fine-grained token that may write gists, but does not get the secret ones listed */
  hidesSecret = false;
  /** the answer to every request instead of the usual one; 'down' = no connection */
  mode: 'ok' | 'down' | { status: number; headers?: Record<string, string>; body?: string } = 'ok';
  /** requests wait until release() */
  held: (() => void)[] | null = null;

  get file(): string {
    return this.gists.find((g) => g.id === GIST)!.files[FEED_FILE];
  }
  /** The learner deletes the file on GitHub, and Claude Code makes it anew. */
  renew(id: string) {
    this.gists = this.gists.map((g) => (g.id === GIST ? { ...g, id, files: { [FEED_FILE]: '{"v":0}' } } : g));
  }
  get writes(): Call[] {
    return this.calls.filter((c) => c.method === 'PATCH');
  }
  /** what the widget reads now */
  get feed(): Record<string, unknown> {
    return JSON.parse(this.file) as Record<string, unknown>;
  }

  hold() {
    this.held = [];
  }
  release() {
    const waiting = this.held ?? [];
    this.held = null;
    for (const go of waiting) go();
  }

  fetch = vi.fn(async (input: string | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input));
    const headers = new Headers(init.headers);
    const call: Call = { method: init.method ?? 'GET', path: url.pathname + url.search, headers, init };
    this.calls.push(call);
    if (this.held) await new Promise<void>((r) => this.held!.push(r));
    if (this.mode === 'down') throw new TypeError('Load failed');
    if (this.mode !== 'ok') return new Response(this.mode.body ?? '{}', { status: this.mode.status, headers: this.mode.headers });
    if (url.origin !== 'https://api.github.com') throw new Error(`unexpected host ${url.origin}`);
    const foreign = headers.get('Authorization') === `Bearer ${FOREIGN_TOKEN}`;
    if (!foreign && headers.get('Authorization') !== `Bearer ${TOKEN}`) return new Response('{"message":"Bad credentials"}', { status: 401 });
    const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
    if (call.method === 'GET' && url.pathname === '/gists') {
      if (foreign) return json([]);
      const page = Number(url.searchParams.get('page') ?? 1);
      const size = Number(url.searchParams.get('per_page') ?? 30);
      const seen = this.hidesSecret ? this.gists.filter((g) => !(FEED_FILE in g.files)) : this.gists;
      const row = (g: Gist) => ({ ...g, files: Object.fromEntries(Object.keys(g.files).map((f) => [f, { filename: f }])) });
      return json(seen.slice((page - 1) * size, page * size).map(row));
    }
    const gist = this.gists.find((g) => url.pathname === `/gists/${g.id}`);
    if (call.method === 'PATCH' && gist && !foreign) {
      const body = JSON.parse(String(init.body)) as { files: Record<string, { content: string }> };
      for (const [name, f] of Object.entries(body.files)) gist.files[name] = f.content;
      call.content = body.files[FEED_FILE]?.content;
      return json({ id: gist.id, history: ['…'] });
    }
    return new Response('{"message":"Not Found"}', { status: 404 });
  });
}
