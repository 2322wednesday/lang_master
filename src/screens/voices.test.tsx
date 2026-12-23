// @vitest-environment jsdom
// Presses every ▶ of the real screens (unit pages, item details, kana chart, word check, weak cards, gloss bubbles)
// with the real content and looks up what they say: a line that linesOf() does not list would come from the phone's
// mechanical voice. The same for sessions: session/bundled.play.test.tsx; for everything the engine can ask:
// lib/audioLines.test.ts.
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item, Lang } from '../types/content';
import type { CardState } from '../types/state';
import type { Line } from '../lib/spoken';

/** what the app asked for: [language, text, voice] */
const said = vi.hoisted(() => [] as [string, string, string | undefined][]);
vi.mock('../lib/tts', () => {
  const add = (l: Line, lang: Lang, voice?: string) => said.push([lang, typeof l === 'string' ? l : l.text, typeof l === 'string' ? voice : l.voice]);
  return {
    ttsSupported: () => true,
    voicesFor: async () => [],
    unlockTts: () => {},
    stopSpeaking: () => {},
    isSpeaking: () => false,
    speak: async (text: string, lang: Lang, o?: { voice?: string }) => void add(text, lang, o?.voice),
    speakLines: async (lines: readonly Line[], lang: Lang) => void lines.forEach((l) => add(l, lang)),
  };
});
vi.mock('../lib/sfx', () => ({ unlockAudio: () => {}, sfx: { correct: () => {}, wrong: () => {}, complete: () => {}, tap: () => {} } }));

import { glossSpeech, useGlossPopover } from '../components/GlossText';
import { coverage, decks, kana, units } from '../lib/audioLines.fixture';
import { KANA_PREFIX } from '../lib/items';
import { SOUND_SAMPLES, VOICE_SAMPLES, type VoiceId } from '../lib/spoken';
import { parseHash, type Route } from '../lib/router';
import { initialState, useStore } from '../state/store';
import DeckTriage from './DeckTriage';
import ItemDetail from './ItemDetail';
import Kana from './Kana';
import Unit from './Unit';
import Weak from './Weak';

/** Every item and gloss with PLAY_ALL=all, else a spread-out sample. */
const ALL = !!process.env.PLAY_ALL;
const some = <T,>(list: readonly T[], every: number): T[] => (ALL ? [...list] : list.filter((_, i) => i % every === 0));

const heard = coverage();
let root: Root | null = null;
let host: HTMLDivElement;

const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
/** Content files are imported when a screen asks for them; on a fresh checkout that can take a while. */
async function until(done: () => boolean) {
  for (const end = Date.now() + 20_000; !done() && Date.now() < end; ) await flush();
}
async function show(node: ReactNode) {
  if (root) await act(async () => root!.unmount());
  host?.remove();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
  await until(() => !host.textContent?.includes('불러오'));
}
const click = (el: HTMLElement) => act(async () => el.click());
const plays = () => [...host.querySelectorAll<HTMLButtonElement>('button')].filter((b) => /듣기$/.test(b.getAttribute('aria-label') ?? b.textContent?.trim() ?? ''));
async function pressAll() {
  const list = plays();
  for (const b of list) await click(b);
  return list.length;
}
const at = (path: string): Route => parseHash(`#${path}`);

/** Looks up what was said since the last call. */
function check(where: string): number {
  for (const [lang, text, voice] of said) heard.say(lang as Lang, text, voice as VoiceId | undefined, where);
  return said.splice(0).length;
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
});
beforeEach(() => {
  said.length = 0;
  heard.missing.clear();
  useStore.setState({ ...initialState(), hydrated: true });
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
  useGlossPopover.setState({ open: null });
});

const allItems = [...units.flatMap((u) => u.items), ...decks.flatMap((d) => d.items)];
const missing = () => [...heard.missing].map(([line, where]) => `${line}   (${where})`);

describe('every ▶ on the screens has a recording', () => {
  it('unit pages: examples, items, dialogue lines, 전체 듣기', async () => {
    for (const u of units) {
      await show(<Unit route={at(`/unit/${u.id}`)} />);
      const n = await pressAll();
      const lines = u.dialogues.flatMap((d) => d.lines).length;
      const examples = u.grammar.flatMap((g) => g.examples).length;
      expect(n, u.id).toBeGreaterThanOrEqual(u.items.length + lines + u.dialogues.length + examples);
      expect(check(u.id)).toBeGreaterThanOrEqual(n + lines - u.dialogues.length); // 전체 듣기 says every line
    }
    expect(missing()).toEqual([]);
  }, 60_000);

  it('item details: the item (also 🐢) and its examples', async () => {
    const kanaItems = kana.chars.map((c) => `${KANA_PREFIX}${c.char}`);
    const list = [...some(allItems, 9).map((i) => i.id), ...some(kanaItems, 15)];
    let n = 0;
    for (const id of list) {
      await show(<ItemDetail route={at(`/item/${encodeURIComponent(id)}`)} />);
      n += await pressAll();
      check(id);
    }
    expect(n).toBeGreaterThan(list.length * 2);
    expect(missing()).toEqual([]);
  }, 120_000);

  it('kana chart: every character and the words of its sheet', async () => {
    for (const [i, script] of ['히라가나', '가타카나'].entries()) {
      await show(<Kana route={at('/kana')} />);
      const chip = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === script)!;
      await click(chip);
      const cells = host.querySelectorAll<HTMLButtonElement>('.kn-cell:not(.blank)').length;
      expect(cells).toBeGreaterThan(100 - i);
      for (let c = 0; c < cells; c++) {
        await click(host.querySelectorAll<HTMLButtonElement>('.kn-cell:not(.blank)')[c]);
        for (const b of document.querySelectorAll<HTMLButtonElement>('.kn-sheet button[aria-label$="듣기"]')) await click(b);
      }
      expect(check(script)).toBeGreaterThan(cells * 3);
    }
    expect(missing()).toEqual([]);
  }, 60_000);

  it('word check: every word of a deck set is read out', async () => {
    for (const d of decks) {
      await show(<DeckTriage route={at(`/deck/${d.id}/triage`)} />);
      await pressAll();
      for (let i = 0; i < d.items.length; i++) {
        const no = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith('몰라요'));
        if (no) await click(no);
      }
      expect(check(d.id), d.id).toBeGreaterThanOrEqual(d.items.length);
    }
    expect(missing()).toEqual([]);
  }, 60_000);

  it('weak cards', async () => {
    const weak = some(allItems, 9);
    const card = (i: Item) => ({ lang: i.lang, k: i.kind, m: 7, s: 1, sf: 1, d: 5, st: 2, ss: 3, due: 0, lr: 0, sd: 1, ls: 0, r: 9, l: 6, intro: 0 }) as unknown as CardState;
    useStore.setState({ cards: Object.fromEntries(weak.map((i) => [i.id, card(i)])) });
    await show(<Weak route={at('/weak')} />);
    await until(() => plays().length > 0);
    expect(await pressAll()).toBeGreaterThan(0);
    check('약점 카드');
    expect(missing()).toEqual([]);
  }, 60_000);

  it('gloss bubbles: each says the word it explains', async () => {
    for (const u of units.filter((x) => x.lang === 'en')) {
      await show(<Unit route={at(`/unit/${u.id}`)} />);
      const words = some([...host.querySelectorAll<HTMLElement>('.gl-run')], 12);
      expect(words.length).toBeGreaterThan(5);
      for (const w of words) {
        await click(w);
        const say = document.querySelector<HTMLButtonElement>('.gl-pop-say');
        if (say) await click(say);
      }
      expect(check(`${u.id} gloss`)).toBeGreaterThan(5);
    }
    // the rest of them, through the function the bubble uses
    for (const c of [...units, ...decks])
      for (const entries of Object.values(c.glosses ?? {})) for (const e of entries) if (glossSpeech(e)) heard.say('en', glossSpeech(e), undefined, `${c.id} gloss`);
    expect(missing()).toEqual([]);
  }, 60_000);

  it('the fixed samples (온보딩, 설정, 진단)', () => {
    for (const lang of ['ja', 'en'] as const) {
      heard.say(lang, SOUND_SAMPLES[lang], undefined, '온보딩');
      for (const voice of [undefined, 'f1', 'm1'] as const) heard.say(lang, VOICE_SAMPLES[lang], voice, '설정');
    }
    expect(missing()).toEqual([]);
  });
});
