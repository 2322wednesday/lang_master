// @vitest-environment jsdom
// Plays EVERY bundled session (all lessons, unit reviews, kana lessons, deck sets) to the result view
// with a generic driver (any answer) — catches content that crashes or blocks the session player.
// It also presses every ▶ on the way and looks up what is said: each line needs a recording (lib/audioLines.ts).
// Slow (~100 sessions): apart from a few of them, it runs only with PLAY_ALL set to "all" or a comma list of ja,en,kana,deck,review
// (e.g. PLAY_ALL=kana npx vitest run src/session/bundled.play.test.tsx; run one process per group to parallelize).
import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Lang } from '../types/content';
import type { Line, VoiceId } from '../lib/spoken';

/** what was said: [language, line, voice] */
const said = vi.hoisted(() => [] as [string, unknown, string | undefined][]);
vi.mock('../lib/tts', () => ({
  ttsSupported: () => false,
  voicesFor: async () => [],
  unlockTts: () => {},
  stopSpeaking: () => {},
  isSpeaking: () => false,
  speak: async (text: string, lang: string, o?: { voice?: string }) => void said.push([lang, text, o?.voice]),
  speakLines: async (lines: readonly unknown[], lang: string) => void said.push(...lines.map((l): [string, unknown, undefined] => [lang, l, undefined])),
}));
vi.mock('../lib/sfx', () => ({ unlockAudio: () => {}, sfx: { correct: () => {}, wrong: () => {}, complete: () => {}, tap: () => {} } }));

import { initialState, useStore } from '../state/store';
import { prepareDeck, prepareKana, prepareLesson, prepareUnitReview } from '../engine/prepare';
import { coverage } from '../lib/audioLines.fixture';
import { textOf, voiceOf } from '../lib/spoken';
import { SessionRunner } from './SessionRunner';

const CONTENT = path.resolve(process.cwd(), 'src/content');
const json = (p: string) => JSON.parse(fs.readFileSync(path.join(CONTENT, p), 'utf8'));
const files = (dir: string) => (fs.existsSync(path.join(CONTENT, dir)) ? fs.readdirSync(path.join(CONTENT, dir)).filter((f) => f.endsWith('.json')).sort() : []);
const units = [...files('ja/units').map((f) => 'ja/units/' + f), ...files('en/units').map((f) => 'en/units/' + f)].map((p) => json(p) as { id: string; lessons: { id: string }[] });
const kana = fs.existsSync(path.join(CONTENT, 'ja/kana.json')) ? (json('ja/kana.json').lessons as { id: string }[]) : [];
const decks = files('en/deck').map((f) => f.replace(/\.json$/, ''));

const PLAY = new Set((process.env.PLAY_ALL ?? '').split(',').map((x) => x.trim()).filter(Boolean));
const on = (group: string) => PLAY.has('all') || PLAY.has('1') || PLAY.has(group);

const dupes: string[] = [];
let current = '';
const heard = coverage();
/** Presses the ▶ buttons on screen (the 🐢 ones say the same). */
async function listen() {
  for (const b of buttons().filter((x) => /듣기$/.test(x.getAttribute('aria-label') ?? x.textContent?.trim() ?? '') && !/천천히/.test(x.getAttribute('aria-label') ?? '')))
    if (b.isConnected) await act(async () => b.click());
  for (const [lang, line, voice] of said.splice(0)) heard.say(lang as Lang, textOf(line as Line), voiceOf(line as Line) ?? (voice as VoiceId | undefined), current);
}

let root: Root | null = null;
let host: HTMLDivElement;

async function flush(ms = 0) {
  for (let i = 0; i < 3; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
}

const buttons = (sel = 'button') => [...host.querySelectorAll<HTMLButtonElement>(sel)].filter((b) => !b.disabled);
const button = (text: string) => buttons().find((b) => b.textContent?.trim().startsWith(text));

async function click(el: HTMLElement, wait = 0) {
  await act(async () => el.click());
  await flush(wait);
}

/** Answers whatever step is on screen; returns false when no step control is left. */
async function drive(): Promise<boolean> {
  await listen();
  const next = button('계속');
  if (host.querySelector('.ss-feedback') && next) return click(next).then(() => true);
  const intro = button('알겠어요');
  if (intro) return click(intro).then(() => true);
  const choice = buttons('button.ss-choice')[0];
  if (choice) {
    // option text without the number-key hint (<span class="key">, list layout only)
    const texts = buttons('button.ss-choice').map((b) => {
      const c = b.cloneNode(true) as HTMLElement;
      c.querySelectorAll('.key').forEach((k) => k.remove());
      return (c.textContent ?? '').trim();
    });
    if (new Set(texts).size !== texts.length) dupes.push(`${current}: ${texts.join(' | ')}`);
    await click(choice);
    await click(button('확인') ?? button('다음')!);
    return true;
  }
  const tile = buttons('.ss-bank button.ss-tile')[0];
  if (tile) {
    await click(tile);
    await click(button('확인') ?? button('다음')!);
    return true;
  }
  const input = host.querySelector<HTMLInputElement>('input.ss-type-input:not([readonly])');
  if (input) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'x');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button('확인') ?? button('다음')!);
    return true;
  }
  if (host.querySelector('.ss-match')) {
    const cols = [...host.querySelectorAll('.ss-match-col')];
    for (const l of [...cols[0].querySelectorAll<HTMLButtonElement>('button')]) {
      for (const r of [...cols[1].querySelectorAll<HTMLButtonElement>('button')]) {
        if (l.disabled) break;
        if (r.disabled) continue;
        await click(l);
        await click(r, 320);
      }
    }
    await flush(450);
    return true;
  }
  const said = button('말해 봤어요');
  if (said) {
    await click(said);
    await click(button('잘 말했어요')!);
    return true;
  }
  const line = button('다음 대사');
  if (line) return click(line).then(() => true);
  const done = button('계속') ?? button('확인');
  if (done) return click(done).then(() => true);
  return false;
}

async function play(prepare: () => Promise<import('../engine/types').Session>, routeKey: string) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <StrictMode>
        <SessionRunner prepare={prepare} routeKey={routeKey} onRestart={() => {}} />
      </StrictMode>,
    ),
  );
  await flush();
  // the first load of a content file can take a while in the test environment
  let start = button('시작하기');
  for (let i = 0; !start && i < 100 && host.textContent?.includes('준비하고 있어요'); i++) {
    await flush(50);
    start = button('시작하기');
  }
  if (!start) throw new Error(`no start button: ${host.textContent}`);
  await click(start);
  let guard = 0;
  while (guard++ < 900 && !host.querySelector('.ss-result') && (await drive()));
  await flush();
  if (!host.querySelector('.ss-result')) throw new Error(`stuck after ${guard} moves: ${host.textContent}`);
  expectRecorded();
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  window.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a');
    if (a && !a.getAttribute('href')?.startsWith('#')) e.preventDefault();
  });
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useStore.setState({ ...initialState(), hydrated: true });
});

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
});

/** Every line that was said has a recording. */
function expectRecorded() {
  expect([...heard.missing].map(([line, where]) => `${line}   (${where})`)).toEqual([]);
}

afterAll(() => {
  if (PLAY.size) console.log(`${heard.count()} lines said`);
  if (dupes.length) console.warn(`duplicate choice texts (${dupes.length}):\n` + dupes.join('\n'));
});

// quick ones: without a matching exercise, where this driver tries every wrong pair first
describe.runIf(PLAY.size === 0)('a few of them, saying only recorded lines', () => {
  const story = (lang: string) => units.filter((u) => u.id.startsWith(lang)).flatMap((u) => u.lessons.filter((l) => 'dialogue' in l))[0].id;
  const list: [string, () => Promise<import('../engine/types').Session>][] = [
    [`story ${story('ja')}`, () => prepareLesson(story('ja'))],
    [`story ${story('en')}`, () => prepareLesson(story('en'))],
    [`deck ${decks[0]}`, () => prepareDeck(decks[0])],
  ];
  it.each(list)('%s', async (what, prepare) => {
    current = what;
    const before = heard.count();
    await play(prepare, `#/${what}`);
    expect(heard.count() - before).toBeGreaterThan(5);
  }, 60_000);
});

describe.skipIf(PLAY.size === 0)('every bundled session plays to the end', () => {
  for (const u of units.filter((x) => on(x.id.slice(0, 2)))) {
    for (const l of u.lessons) {
      it(`lesson ${l.id}`, async () => {
        current = l.id;
        await play(() => prepareLesson(l.id), `#/lesson/${l.id}`);
        expect(host.querySelector('.ss-result')).not.toBeNull();
      }, 120_000);
    }
  }
  for (const k of on('kana') ? kana : []) {
    it(`kana ${k.id} (every part)`, async () => {
      // a long lesson is played in parts: each finished part is recorded and the next session continues
      for (let part = 1; part <= 8 && !(useStore.getState().progress.kana[k.id] > 0); part++) {
        if (part > 1) {
          await act(async () => root!.unmount());
          host.remove();
        }
        current = `${k.id} part ${part}`;
        await play(() => prepareKana(k.id), `#/kana/${k.id}`);
        expect(host.querySelector('.ss-result')).not.toBeNull();
      }
      expect(useStore.getState().progress.kana[k.id]).toBeGreaterThan(0);
    }, 300_000);
  }
  for (const d of on('deck') ? decks : []) {
    it(`deck ${d}`, async () => {
      current = d;
      await play(() => prepareDeck(d), `#/deck/${d}/learn`);
      expect(host.querySelector('.ss-result')).not.toBeNull();
    }, 120_000);
  }
  for (const u of on('review') ? units : []) {
    it(`unit review ${u.id} (after its lessons)`, async () => {
      current = u.id + ' review';
      for (const l of u.lessons) {
        await play(() => prepareLesson(l.id), `#/lesson/${l.id}`);
        await act(async () => root!.unmount());
        host.remove();
      }
      await play(() => prepareUnitReview(u.id), `#/unit-review/${u.id}`);
      expect(host.querySelector('.ss-result')).not.toBeNull();
    }, 300_000);
  }
});
