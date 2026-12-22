// @vitest-environment jsdom
// Tap-to-gloss: glossed runs, the bubble (ko + base + 🔊), phrase highlighting, closing, keyboard use;
// TargetText without glosses renders exactly as before.
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GlossEntry } from '../types/content';

vi.mock('../lib/tts', () => ({
  ttsSupported: () => true,
  voicesFor: async () => [],
  unlockTts: () => {},
  stopSpeaking: vi.fn(),
  isSpeaking: () => false,
  speak: vi.fn(() => Promise.resolve()),
  speakLines: vi.fn(() => Promise.resolve()),
}));
vi.mock('../lib/sfx', () => ({ unlockAudio: () => {}, sfx: { correct: vi.fn(), wrong: vi.fn(), complete: vi.fn(), tap: vi.fn() } }));

import { speak } from '../lib/tts';
import { clearGlosses, registerGlosses } from '../lib/gloss';
import { initialState, useStore } from '../state/store';
import { bubblePosition, GLOSS_HINT_ID, GLOSS_LIVE_ID, GlossText, glossHeadword, glossSpeech, useGlossPopover, type RunLine } from './GlossText';
import { TargetText } from './ui';

const S = 'We should take the delay into account before we exceed the budget.';
const E: GlossEntry[] = [
  { text: 'take … into account', ko: '~을 고려하다', base: 'take sth into account' },
  { text: 'delay', ko: '지연' },
  { text: 'exceed', ko: '초과하다' },
  { text: 'budget', ko: '예산' },
];

let host: HTMLDivElement;
let root: Root | null = null;

async function render(el: ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(el));
}

const runs = () => [...host.querySelectorAll<HTMLElement>('.gl-run')];
const run = (text: string) => runs().find((r) => r.textContent === text)!;
const pop = () => document.querySelector<HTMLElement>('.gl-pop');
const tap = (el: Element) =>
  act(async () => {
    el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    (el as HTMLElement).click();
  });
const key = (el: Element, k: string, init: KeyboardEventInit = {}) =>
  act(async () => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })));
const keyUp = (el: Element, k: string) => act(async () => void el.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true, cancelable: true })));
const frame = () => act(async () => void (await new Promise<void>((r) => requestAnimationFrame(() => r()))));
/** what document.elementFromPoint sees (jsdom has no layout): the top element at every point */
const topAt = (el: Element | null) => {
  (document as { elementFromPoint?: unknown }).elementFromPoint = () => el;
};

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.mocked(speak).mockClear();
  useStore.setState({ ...initialState(), hydrated: true });
});

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
  clearGlosses();
  useGlossPopover.setState({ open: null });
  delete (document as { elementFromPoint?: unknown }).elementFromPoint;
});

describe('GlossText', () => {
  it('keeps the sentence as it is and makes the glossed runs buttons', async () => {
    await render(<GlossText text={S} entries={E} />);
    expect(host.textContent).toBe(S);
    expect(host.firstElementChild?.getAttribute('lang')).toBe('en');
    expect(runs().map((r) => r.textContent)).toEqual(['take', 'delay', 'into account', 'exceed', 'budget']);
    for (const r of runs()) {
      expect(r.getAttribute('role')).toBe('button');
      expect(r.tabIndex).toBe(0);
      expect(r.getAttribute('aria-expanded')).toBe('false');
      // a screen reader reads the words themselves (no label replacing them) and "뜻 보기" as the hint
      expect(r.hasAttribute('aria-label')).toBe(false);
      expect(r.getAttribute('aria-describedby')).toBe(GLOSS_HINT_ID);
    }
    const hint = document.getElementById(GLOSS_HINT_ID)!;
    expect(hint.textContent).toBe('뜻 보기');
    expect(hint.hidden).toBe(true);
    expect(document.getElementById(GLOSS_LIVE_ID)?.getAttribute('aria-live')).toBe('polite');
    expect(pop()).toBeNull();
  });

  it('opens a bubble with the dictionary form and the Korean meaning on tap, and highlights every part of the phrase', async () => {
    await render(<GlossText text={S} entries={E} />);
    await tap(run('into account'));
    const p = pop()!;
    expect(p).not.toBeNull();
    expect(p.parentElement).toBe(document.body); // portalled out of the step's transforms
    expect(p.getAttribute('role')).toBe('dialog');
    expect(p.querySelector('.gl-pop-word')?.textContent).toBe('take sth into account');
    expect(p.querySelector('.gl-pop-ko')?.textContent).toBe('~을 고려하다');
    expect(runs().filter((r) => r.classList.contains('on')).map((r) => r.textContent)).toEqual(['take', 'into account']);
    expect(run('take').getAttribute('aria-expanded')).toBe('true');
    expect(run('take').getAttribute('aria-controls')).toBe(p.id);

    await act(async () => p.querySelector<HTMLButtonElement>('.gl-pop-say')!.click());
    expect(speak).toHaveBeenCalledWith('take something into account', 'en');
  });

  it('reads the meaning out when the bubble opens (a tap leaves the focus where it was)', async () => {
    await render(<GlossText text={S} entries={E} />);
    const live = document.getElementById(GLOSS_LIVE_ID)!;
    live.textContent = ''; // the region is shared app-wide (and by the tests before this one)
    await tap(run('into account'));
    expect(live.textContent).toBe('take something into account: ~을 고려하다');
    await tap(run('budget'));
    expect(live.textContent).toBe('budget: 예산');
    await tap(run('budget'));
    await tap(run('budget')); // the same words again are read again
    expect(live.textContent?.trim()).toBe('budget: 예산');
    expect(live.textContent).not.toBe('budget: 예산');
  });

  it('shows the text when there is no base and moves to another word on the next tap', async () => {
    await render(<GlossText text={S} entries={E} />);
    await tap(run('delay'));
    expect(pop()?.querySelector('.gl-pop-word')?.textContent).toBe('delay');
    await tap(run('budget'));
    expect(document.querySelectorAll('.gl-pop')).toHaveLength(1);
    expect(pop()?.querySelector('.gl-pop-ko')?.textContent).toBe('예산');
    expect(runs().filter((r) => r.classList.contains('on')).map((r) => r.textContent)).toEqual(['budget']);
  });

  it('closes on a second tap on the word, a tap outside, Escape and navigation', async () => {
    await render(<GlossText text={S} entries={E} />);
    await tap(run('delay'));
    await tap(run('delay'));
    expect(pop()).toBeNull();

    await tap(run('delay'));
    await act(async () => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(pop()).toBeNull();

    await tap(run('delay'));
    await act(async () => void pop()!.dispatchEvent(new Event('pointerdown', { bubbles: true }))); // inside: stays
    expect(pop()).not.toBeNull();
    await key(document.body, 'Escape');
    expect(pop()).toBeNull();

    await tap(run('delay'));
    await act(async () => void window.dispatchEvent(new Event('hashchange')));
    expect(pop()).toBeNull();
    expect(runs().some((r) => r.classList.contains('on'))).toBe(false);
  });

  it('stays with its words while the page scrolls (a story scrolling to a new line) and closes once they are gone', async () => {
    await render(<GlossText text={S} entries={E} />);
    await tap(run('delay'));
    topAt(run('delay')); // still on screen
    await act(async () => void window.dispatchEvent(new Event('scroll')));
    await frame();
    await act(async () => void window.dispatchEvent(new Event('resize')));
    await frame();
    expect(pop()).not.toBeNull();
    expect(run('delay').classList.contains('on')).toBe(true);

    topAt(document.querySelector('header') ?? document.body); // under the top bar / off screen
    await act(async () => void window.dispatchEvent(new Event('scroll')));
    await frame();
    expect(pop()).toBeNull();
    expect(runs().some((r) => r.classList.contains('on'))).toBe(false);
  });

  it('places the bubble again when the slide-in around the words ends (it opened mid-animation)', async () => {
    await render(<GlossText text={S} entries={E} />);
    const r = run('delay');
    const at = (x: number) => {
      const box = { left: x, top: 300, right: x + 40, bottom: 320, width: 40, height: 20, x, y: 300, toJSON: () => ({}) } as DOMRect;
      r.getClientRects = () => [box] as unknown as DOMRectList;
      r.getBoundingClientRect = () => box;
    };
    at(222); // 22px to the right: the step is still sliding in
    await tap(r);
    const left0 = parseFloat(pop()!.style.left);
    at(200); // the slide-in ended
    await act(async () => void host.dispatchEvent(new Event('animationend', { bubbles: true })));
    await frame();
    expect(parseFloat(pop()!.style.left)).toBeCloseTo(left0 - 22, 5);
    // the bubble's own pop-in animation is not about the words: nothing to do
    at(150);
    await act(async () => void pop()!.dispatchEvent(new Event('animationend', { bubbles: true })));
    await frame();
    expect(parseFloat(pop()!.style.left)).toBeCloseTo(left0 - 22, 5);
  });

  it('keeps one bubble open across sentences and closes it with its sentence', async () => {
    await render(
      <>
        <GlossText text={S} entries={E} className="one" />
        <GlossText text="The budget is tight." entries={[{ text: 'tight', ko: '빠듯한' }]} className="two" />
      </>,
    );
    await tap(run('delay'));
    await tap(run('tight'));
    expect(document.querySelectorAll('.gl-pop')).toHaveLength(1);
    expect(pop()?.querySelector('.gl-pop-ko')?.textContent).toBe('빠듯한');
    expect(run('delay').classList.contains('on')).toBe(false);
    await act(async () => root!.render(<GlossText text={S} entries={E} className="one" />)); // the step moves on
    expect(pop()).toBeNull();
  });

  it("never shows another entry's meaning when the sentence's glosses change under an open bubble", async () => {
    await render(<GlossText text={S} entries={E} />);
    await tap(run('delay'));
    expect(pop()?.querySelector('.gl-pop-ko')?.textContent).toBe('지연');
    // everything the DOM showed on the way, even for one commit
    const seen: string[] = [];
    const watch = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'characterData') seen.push(r.target.textContent ?? '');
        r.addedNodes.forEach((n) => seen.push(n.textContent ?? ''));
      }
    });
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    // same sentence, other entries: index 1 is now "budget"
    await act(async () => root!.render(<GlossText text={S} entries={[E[0], E[3]]} />));
    seen.push(...watch.takeRecords().flatMap((r) => [r.target.textContent ?? '', ...[...r.addedNodes].map((n) => n.textContent ?? '')]));
    watch.disconnect();
    expect(seen.join('|')).not.toContain('예산');
    expect(pop()).toBeNull();
  });

  it('works from the keyboard: Enter opens and focuses 🔊, Escape closes and returns to the word', async () => {
    await render(<GlossText text={S} entries={E} />);
    const r = run('exceed');
    r.focus();
    await key(r, 'Enter');
    expect(pop()).not.toBeNull();
    expect(document.activeElement).toBe(pop()!.querySelector('.gl-pop-say'));
    await key(document.activeElement!, 'Escape');
    expect(pop()).toBeNull();
    expect(document.activeElement).toBe(r);

    // Space acts on keyup like a button (keydown only keeps the page from scrolling)
    const down = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    await act(async () => void r.dispatchEvent(down));
    expect(down.defaultPrevented).toBe(true);
    expect(pop()).toBeNull();
    await keyUp(r, ' ');
    expect(pop()).not.toBeNull();
    expect(speak).not.toHaveBeenCalled(); // the keyup did not reach 🔊
    await key(document.activeElement!, 'Tab');
    expect(pop()).toBeNull();
    expect(document.activeElement).toBe(r);
  });

  it('ignores a held Enter (auto-repeat) instead of flickering', async () => {
    await render(<GlossText text={S} entries={E} />);
    const r = run('exceed');
    r.focus();
    await key(r, 'Enter', { repeat: true });
    expect(pop()).toBeNull();
    await key(r, 'Enter');
    expect(pop()).not.toBeNull();
    await key(r, 'Enter', { repeat: true });
    await key(r, 'Enter', { repeat: true });
    expect(pop()).not.toBeNull();
  });

  it('leaves the focus alone on a tap and on Escape when the bubble was opened by a tap', async () => {
    const next = document.createElement('button');
    next.textContent = '계속';
    document.body.appendChild(next);
    try {
      await render(<GlossText text={S} entries={E} />);
      next.focus();
      // the press itself does not take the focus (a browser focuses a tabbable element on mousedown)
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      run('delay').dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
      await tap(run('delay'));
      expect(document.activeElement).toBe(next);
      expect(pop()).not.toBeNull();
      await key(next, 'Escape');
      expect(pop()).toBeNull();
      expect(document.activeElement).toBe(next);
    } finally {
      next.remove();
    }
  });

  it('puts the fill-in blank back in place and glosses only the words around it', async () => {
    const key2 = 'Please verify the figures before Friday.';
    const entries: GlossEntry[] = [
      { text: 'verify', ko: '확인하다' },
      { text: 'figures', ko: '수치' },
    ];
    await render(<GlossText text="Please ___ the figures before Friday." entries={entries} glossKey={key2} blank={<span className="ss-blank">verify</span>} />);
    expect(host.textContent).toBe(key2);
    expect(host.querySelector('.ss-blank')?.textContent).toBe('verify');
    expect(runs().map((r) => r.textContent)).toEqual(['figures']);
  });
});

describe('bubble placement', () => {
  const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
  const view = box(0, 56, 390, 844); // under a 56px top bar
  const size = { w: 160, h: 80 };

  it('sits above the whole phrase: never over the part on the line above the tapped one', () => {
    // "turn" ends line 1, "into" starts line 2; "into" was tapped
    const lines: RunLine[] = [
      { box: box(225, 396, 260, 416), tapped: false },
      { box: box(160, 426, 190, 446), tapped: true },
    ];
    const p = bubblePosition(lines, size, view);
    expect(p.below).toBe(false);
    expect(p.top + size.h).toBeLessThanOrEqual(396 - 3 - 8 + 0.01); // bottom (arrow tip) above "turn"
    // the arrow points at "turn", the part on the bubble's side
    expect(p.left + p.arrow).toBeCloseTo(242.5, 5);
  });

  it('points at the tapped part when it is on the bubble side, and keeps a one-line phrase as before', () => {
    const lines: RunLine[] = [
      { box: box(40, 400, 80, 420), tapped: false },
      { box: box(200, 400, 260, 420), tapped: true },
    ];
    const p = bubblePosition(lines, size, view);
    expect(p).toMatchObject({ below: false, top: 400 - 80 - 8 - 3 });
    expect(p.left + p.arrow).toBeCloseTo(230, 5);
  });

  it('goes below the phrase instead of over the sticky top bar', () => {
    // a word right under the top bar: there is room above in the viewport, but not under the bar
    const p = bubblePosition([{ box: box(100, 70, 160, 90), tapped: true }], size, view);
    expect(p.below).toBe(true);
    expect(p.top).toBe(90 + 3 + 8);
    // a phrase over two lines near the top: below its last line, pointing at the part there
    const two = bubblePosition(
      [
        { box: box(250, 70, 300, 90), tapped: true },
        { box: box(20, 100, 60, 120), tapped: false },
      ],
      size,
      view,
    );
    expect(two.below).toBe(true);
    expect(two.top).toBe(120 + 3 + 8);
    expect(two.left + two.arrow).toBeCloseTo(40, 5);
  });

  it('stays inside the screen edges and keeps the arrow on the bubble', () => {
    const left = bubblePosition([{ box: box(2, 400, 30, 420), tapped: true }], size, view);
    expect(left.left).toBe(10);
    expect(left.arrow).toBeGreaterThanOrEqual(16);
    const right = bubblePosition([{ box: box(370, 400, 388, 420), tapped: true }], size, view);
    expect(right.left).toBe(390 - 10 - 160);
    expect(right.arrow).toBeLessThanOrEqual(160 - 16);
  });
});

describe('bubble text', () => {
  it('heads with the base, or the parts of a phrase', () => {
    expect(glossHeadword({ text: 'exceeded', ko: '', base: 'exceed' })).toBe('exceed');
    expect(glossHeadword({ text: 'take...into account', ko: '' })).toBe('take … into account');
  });

  it('speaks the base or the text without gaps and placeholders', () => {
    expect(glossSpeech({ text: 'take … into account', ko: '' })).toBe('take into account');
    expect(glossSpeech({ text: 'is used to', ko: '', base: 'be used to ~ing' })).toBe('be used to');
    expect(glossSpeech({ text: 'kept', ko: '', base: 'keep ~' })).toBe('keep');
    expect(glossSpeech({ text: 'look forward to', ko: '', base: 'look forward to (명사)' })).toBe('look forward to');
  });
});

describe('TargetText', () => {
  const markup = (el: ReactElement) => renderToStaticMarkup(el);

  it('renders exactly as before without glosses', () => {
    useStore.getState().setSettings({ furigana: true });
    for (const [text, lang] of [
      ['Sales exceeded our forecast.', 'en'],
      ['{水|みず}をください。', 'ja'],
    ] as const) {
      const before = markup(<TargetText text={text} lang={lang} className="x" />);
      expect(markup(<TargetText text={text} lang={lang} className="x" gloss />)).toBe(before);
      expect(markup(<TargetText text={text} lang={lang} className="x" gloss="Some other key." />)).toBe(before);
    }
    expect(markup(<TargetText text="Sales exceeded our forecast." lang="en" className="x" />)).toBe('<span lang="en" class="x">Sales exceeded our forecast.</span>');
  });

  it('never glosses Japanese or text without the prop', () => {
    registerGlosses({ 'みずをください。': [{ text: 'みず', ko: '물' }], 'Sales exceeded our forecast.': [{ text: 'exceeded', ko: '넘어섰다' }] });
    expect(markup(<TargetText text="みずをください。" lang="ja" gloss />)).not.toContain('gl-run');
    expect(markup(<TargetText text="Sales exceeded our forecast." lang="en" />)).not.toContain('gl-run');
    expect(markup(<TargetText text="Sales exceeded our forecast." lang="en" gloss />)).toContain('gl-run');
  });

  it('picks up glosses registered after it rendered (content loads lazily)', async () => {
    await render(<TargetText text={S} lang="en" className="ss-example-text" gloss />);
    expect(runs()).toHaveLength(0);
    expect(host.innerHTML).toBe(`<span lang="en" class="ss-example-text">${S}</span>`);
    await act(async () => registerGlosses({ [S]: E }));
    expect(runs()).toHaveLength(5);
    expect(host.querySelector('.ss-example-text')?.textContent).toBe(S);
  });
});
