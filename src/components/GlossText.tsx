// Tap-to-gloss (EN, 말해보카-style): an English sentence whose words and phrases carry the Korean meaning
// they have in that sentence (UnitContent/DeckSet.glosses, indexed by lib/gloss.ts, placed by
// lib/glossMatch.ts). A glossed run has a dotted underline and button semantics (its name is its words, the
// hint "뜻 보기" its description); a tap opens a small bubble with the dictionary form, 🔊 and the Korean
// meaning, announces the meaning to screen readers, and highlights every run of that entry ("take … into
// account"). The bubble sits above the whole phrase (all its parts) or below it, never over the sticky top
// bar; it moves with the page and stays with its words through scrolling and the step's slide-in. One bubble
// at a time, app-wide; it closes on a tap outside, a second tap on the word, Escape, navigation, with its
// sentence (step change) and once its words leave the screen. Styles: src/styles/global.css ("tap-to-gloss").
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import type { GlossEntry } from '../types/content';
import { placeGlosses } from '../lib/glossMatch';
import { clozeEntries, glossesFor, subscribeGlosses } from '../lib/gloss';
import { plain } from '../lib/ruby';
import { speak, unlockTts } from '../lib/tts';
import { unlockAudio } from '../lib/sfx';
import { Icon } from './Icon';

// ---------------------------------------------------------------- the open bubble (one app-wide)

interface OpenGloss {
  /** the GlossText that owns the bubble (useId) */
  owner: string;
  /** index into that GlossText's entry list */
  entry: number;
  /** the entry itself: shown only while the sentence still lists it at `entry` */
  item: GlossEntry;
  /** the tapped run: the arrow points at it when it can */
  anchor: HTMLElement;
  /** opened from the keyboard: focus moves into the bubble, and back to the run when it closes */
  keyboard: boolean;
}

interface GlossPopoverState {
  open: OpenGloss | null;
  show(o: OpenGloss): void;
  /** closes the bubble (only `owner`'s when given) */
  close(owner?: string): void;
}

export const useGlossPopover = create<GlossPopoverState>()((set, get) => ({
  open: null,
  show: (o) => set({ open: o }),
  close: (owner) => {
    if (get().open && (!owner || get().open?.owner === owner)) set({ open: null });
  },
}));

// ---------------------------------------------------------------- helpers

/** " … " (or "...") between the parts of an interrupted phrase */
const GAP = /\s*(?:…|\.\.\.)\s*/g;

/** First line of the bubble: the dictionary form, else the text (a phrase's parts joined with " … "). */
export function glossHeadword(e: GlossEntry): string {
  const base = e.base?.trim();
  if (base) return base;
  return e.text
    .split(GAP)
    .map((p) => p.trim())
    .filter(Boolean)
    .join(' … ');
}

/** What 🔊 says: the base, or the text without " … "; placeholders ("~", "~ing", "(…)") are skipped, sb/sth read out. */
export function glossSpeech(e: GlossEntry): string {
  return (e.base?.trim() || e.text)
    .replace(GAP, ' ')
    .replace(/[（(][^）)]*[）)]/g, ' ')
    .replace(/[~〜～]\p{L}*/gu, ' ')
    .replace(/\bsb\b/g, 'someone')
    .replace(/\bsth\b/g, 'something')
    .replace(/\//g, ' or ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The entries of a sentence from the index; re-renders when they are registered (content loads lazily). */
export function useGlossEntries(key: string | null | undefined): readonly GlossEntry[] | undefined {
  const get = () => glossesFor(key);
  return useSyncExternalStore(subscribeGlosses, get, get);
}

// ---------------------------------------------------------------- screen readers

/** id of the one hidden "뜻 보기" every glossed run points at (aria-describedby): the run's name stays its words */
export const GLOSS_HINT_ID = 'gl-hint';
/** id of the polite live region that reads out a bubble's meaning when it opens (a tap leaves focus where it is) */
export const GLOSS_LIVE_ID = 'gl-live';

/** Creates the hint and the live region once (at the end of <body>); returns the live region. */
function a11yNodes(): HTMLElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (!document.getElementById(GLOSS_HINT_ID)) {
    const hint = document.createElement('span');
    hint.id = GLOSS_HINT_ID;
    hint.hidden = true;
    hint.textContent = '뜻 보기';
    document.body.appendChild(hint);
  }
  let live = document.getElementById(GLOSS_LIVE_ID);
  if (!live) {
    live = document.createElement('div');
    live.id = GLOSS_LIVE_ID;
    live.className = 'gl-live';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    document.body.appendChild(live);
  }
  return live;
}

/** Reads `text` out (a repeat of the same words is read again). */
function announce(text: string): void {
  const live = a11yNodes();
  if (live) live.textContent = live.textContent === text ? `${text}\u00a0` : text;
}

// ---------------------------------------------------------------- sentence

/**
 * An English sentence with tappable glossed runs. `glossKey`: the example the sentence was cut from (a
 * fill-in sentence borrows its entries; the blanked words' entries are left out). `blank` replaces the
 * sentence's "___" (the cloze blank keeps its own look; a phrase never spans it).
 */
export function GlossText({
  text,
  entries,
  glossKey,
  className,
  blank,
}: {
  text: string;
  entries: readonly GlossEntry[];
  glossKey?: string;
  className?: string;
  blank?: ReactNode;
}) {
  const owner = useId();
  const popId = `${owner}gloss`;
  const sentence = useRef<HTMLSpanElement>(null);
  const list = useMemo(() => (glossKey && glossKey !== text ? clozeEntries(text, glossKey, entries) : entries), [text, glossKey, entries]);
  const placement = useMemo(() => placeGlosses(text, list), [text, list]);
  const open = useGlossPopover((s) => (s.open?.owner === owner ? s.open : null));

  // the hint and the live region exist before the first tap (a live region added with its text is not read)
  useEffect(() => void a11yNodes(), []);
  // the bubble never outlives its sentence (step change, navigation) or survives new content
  useEffect(() => () => useGlossPopover.getState().close(owner), [owner, placement]);

  const toggle = (entry: number, anchor: HTMLElement, keyboard: boolean) => {
    const st = useGlossPopover.getState();
    const item = list[entry];
    if (st.open?.owner === owner && st.open.entry === entry) st.close(owner);
    else if (item) st.show({ owner, entry, item, anchor, keyboard });
  };

  let blankShown = blank === undefined;
  const nodes = placement.segments.map((seg, i) => {
    if (seg.entry === undefined) {
      const k = blankShown ? -1 : seg.text.indexOf('___');
      if (k < 0) return <Fragment key={i}>{seg.text}</Fragment>;
      blankShown = true;
      return (
        <Fragment key={i}>
          {seg.text.slice(0, k)}
          {blank}
          {seg.text.slice(k + 3)}
        </Fragment>
      );
    }
    const e = seg.entry;
    const on = open?.entry === e;
    return (
      <span
        key={i}
        role="button"
        tabIndex={0}
        className={on ? 'gl-run on' : 'gl-run'}
        data-gloss-run=""
        data-gloss-entry={e}
        aria-describedby={GLOSS_HINT_ID}
        aria-haspopup="dialog"
        aria-expanded={on}
        aria-controls={on ? popId : undefined}
        // a tap only peeks: the keyboard focus stays where it was (e.g. on the feedback sheet's 계속)
        onMouseDown={(ev) => ev.preventDefault()}
        onClick={(ev) => toggle(e, ev.currentTarget, false)}
        onKeyDown={(ev) => {
          // like a native button: Enter acts on keydown (not on auto-repeat), Space on keyup (no page scroll)
          if (ev.key === 'Enter') {
            ev.preventDefault();
            if (!ev.repeat) toggle(e, ev.currentTarget, true);
          } else if (ev.key === ' ') ev.preventDefault();
        }}
        onKeyUp={(ev) => {
          if (ev.key !== ' ') return;
          ev.preventDefault();
          toggle(e, ev.currentTarget, true);
        }}
      >
        {seg.text}
      </span>
    );
  });

  // the entry list can change under an open bubble for one paint (new content) before the effect closes it
  const active = open && list[open.entry] === open.item ? open.item : undefined;
  return (
    <>
      <span ref={sentence} lang="en" className={className}>
        {nodes}
        {blankShown ? null : blank}
      </span>
      {open && active && typeof document !== 'undefined'
        ? createPortal(
            <GlossBubble key={`${open.entry}`} id={popId} owner={owner} index={open.entry} entry={active} anchor={open.anchor} sentence={sentence} keyboard={open.keyboard} />,
            document.body,
          )
        : null}
    </>
  );
}

/**
 * TargetText's `gloss` path: the sentence's entries from the index (key = `glossKey`), rendered by
 * GlossText; a sentence without entries renders exactly like TargetText.
 */
export function GlossedText({ text, glossKey, className }: { text: string; glossKey: string; className?: string }) {
  const entries = useGlossEntries(glossKey);
  if (!entries?.length)
    return (
      <span lang="en" className={className}>
        {plain(text)}
      </span>
    );
  return <GlossText text={text} entries={entries} glossKey={glossKey} className={className} />;
}

// ---------------------------------------------------------------- bubble placement

/** space between the words and the arrow tip, arrow height, distance kept from the edges and bars (px) */
const NEAR = 3;
const ARROW = 8;
const EDGE = 10;

/** the app's sticky top bars (session top bar, page header): the bubble never covers them */
const TOP_BARS = '.ss-top, .topbar';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** One line box of a run of the open entry (viewport px); `tapped`: it belongs to the run that was tapped. */
export interface RunLine {
  box: Box;
  tapped: boolean;
}

export interface BubblePos {
  /** viewport px */
  top: number;
  left: number;
  /** arrow x inside the bubble */
  arrow: number;
  below: boolean;
}

/**
 * Where the bubble goes (viewport px). It sits above every line of the entry's runs — so it never covers
 * another part of an interrupted phrase ("turn … into" across two lines) — or below them when there is not
 * enough room above and more below. `view` is the free part of the screen: inside the safe area and under
 * the sticky top bar. The arrow points at the tapped run's line on the bubble's side, else at the phrase's
 * part on that side (its first part above, its last below).
 */
export function bubblePosition(lines: readonly RunLine[], size: { w: number; h: number }, view: Box): BubblePos {
  const top = Math.min(...lines.map((l) => l.box.top));
  const bottom = Math.max(...lines.map((l) => l.box.bottom));
  const need = size.h + ARROW + NEAR;
  const aboveRoom = top - view.top - EDGE;
  const belowRoom = view.bottom - EDGE - bottom;
  const below = aboveRoom < need && belowRoom > aboveRoom;
  const half = (b: Box) => (b.bottom - b.top) / 2;
  const side = lines.filter((l) => (below ? l.box.bottom >= bottom - half(l.box) : l.box.top <= top + half(l.box)));
  const target = (side.find((l) => l.tapped) ?? (below ? side[side.length - 1] : side[0])).box;
  const minTop = view.top + EDGE;
  const maxTop = Math.max(minTop, view.bottom - EDGE - size.h);
  const y = Math.min(maxTop, Math.max(minTop, below ? bottom + NEAR + ARROW : top - need));
  const cx = (target.left + target.right) / 2;
  const minLeft = view.left + EDGE;
  const maxLeft = Math.max(minLeft, view.right - EDGE - size.w);
  const x = Math.min(maxLeft, Math.max(minLeft, cx - size.w / 2));
  const arrow = Math.min(Math.max(cx - x, ARROW + 8), Math.max(ARROW + 8, size.w - ARROW - 8));
  return { top: y, left: x, arrow, below };
}

/** Safe-area insets (notch, home indicator) in px. */
function safeInsets(): { top: number; right: number; bottom: number; left: number } {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const px = (v: string) => parseFloat(v) || 0;
  const out = { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) };
  probe.remove();
  return out;
}

type Insets = ReturnType<typeof safeInsets>;

/** The free part of the screen (viewport px): inside the safe area `safe`, under the sticky top bar. */
function freeView(safe: Insets): Box {
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  let top = safe.top;
  for (const bar of document.querySelectorAll<HTMLElement>(TOP_BARS)) {
    const r = bar.getBoundingClientRect();
    if (r.height > 0 && r.top <= 1 && r.bottom > top) top = r.bottom;
  }
  return { left: safe.left, top, right: vw - safe.right, bottom: vh - safe.bottom };
}

/** Line boxes of the runs (a run that wraps has one per line). */
function lineBoxes(runs: readonly HTMLElement[], tapped: HTMLElement): RunLine[] {
  const out: RunLine[] = [];
  for (const run of runs) {
    let rects = Array.from(run.getClientRects()).filter((r) => r.width > 0 || r.height > 0);
    if (!rects.length) rects = [run.getBoundingClientRect()];
    for (const r of rects) out.push({ box: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, tapped: run === tapped });
  }
  return out;
}

/** Whether any line of the runs can still be seen: on screen and not under a sticky bar or sheet. */
function onScreen(lines: readonly RunLine[], runs: readonly HTMLElement[]): boolean {
  if (typeof document.elementFromPoint !== 'function') return true;
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  return lines.some(({ box }) => {
    const x = (box.left + box.right) / 2;
    const y = (box.top + box.bottom) / 2;
    if (x < 0 || y < 0 || x >= vw || y >= vh) return false;
    const hit = document.elementFromPoint(x, y);
    return !!hit && runs.some((r) => r === hit || r.contains(hit));
  });
}

/** the bubble's position in page px (position: absolute in <body>: it scrolls with the words, no lag) */
interface PagePos {
  top: number;
  left: number;
  arrow: number;
  below: boolean;
}

const samePos = (a: PagePos | null, b: PagePos) =>
  !!a && a.below === b.below && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.arrow - b.arrow) < 0.5;

// ---------------------------------------------------------------- bubble

function GlossBubble({
  id,
  owner,
  index,
  entry,
  anchor,
  sentence,
  keyboard,
}: {
  id: string;
  owner: string;
  /** the entry's index in its sentence (its runs carry data-gloss-entry) */
  index: number;
  entry: GlossEntry;
  anchor: HTMLElement;
  sentence: { readonly current: HTMLElement | null };
  keyboard: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<PagePos | null>(null);
  const [playing, setPlaying] = useState(false);
  const head = glossHeadword(entry);
  const say = glossSpeech(entry);

  /** Closes this bubble; focus inside it (or `refocus`) goes back to the run. */
  const close = useCallback(
    (refocus = false) => {
      const st = useGlossPopover.getState();
      if (st.open?.owner !== owner) return;
      const back = refocus || !!(ref.current && ref.current.contains(document.activeElement));
      st.close(owner);
      if (back && anchor.isConnected) anchor.focus({ preventScroll: true });
    },
    [owner, anchor],
  );

  /** safe-area insets, measured once per bubble (again after a resize) */
  const insets = useRef<Insets | null>(null);

  /** Places the bubble against the entry's runs; `check`: closes it instead once they are off screen. */
  const place = useCallback(
    (check: boolean) => {
      const el = ref.current;
      if (!el) return;
      if (!anchor.isConnected) return close();
      const found = sentence.current ? Array.from(sentence.current.querySelectorAll<HTMLElement>(`[data-gloss-entry="${index}"]`)) : [];
      const runs = found.length ? found : [anchor];
      const lines = lineBoxes(runs, anchor);
      if (check && !onScreen(lines, runs)) return close();
      insets.current ??= safeInsets();
      const p = bubblePosition(lines, { w: el.offsetWidth, h: el.offsetHeight }, freeView(insets.current));
      const next: PagePos = { top: p.top + window.scrollY, left: p.left + window.scrollX, arrow: p.arrow, below: p.below };
      setPos((prev) => (samePos(prev, next) ? prev : next));
    },
    [anchor, index, sentence, close],
  );

  useLayoutEffect(() => place(false), [place, entry]);

  // the meaning is read out (a tap leaves the focus on the page; a keyboard open also moves it into the bubble)
  useEffect(() => announce(`${say || head}: ${entry.ko}`), [say, head, entry.ko]);

  // opened from the keyboard: focus moves into the bubble once it is placed (a hidden element cannot take focus)
  const focused = useRef(false);
  useEffect(() => {
    if (!keyboard || !pos || focused.current || !ref.current) return;
    focused.current = true;
    (ref.current.querySelector<HTMLElement>('button') ?? ref.current).focus({ preventScroll: true });
  }, [keyboard, pos]);

  useEffect(() => {
    // Scrolling (also the story's smooth scroll to a new line) and resizing (iOS bars, rotation) move the
    // words: follow them, close once they are gone. The end of an animation around them (the step's
    // slide-in) only moves them into place. One placement per frame.
    let frame = 0;
    let check = false;
    const follow = (withCheck: boolean) => {
      check ||= withCheck;
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          const c = check;
          check = false;
          place(c);
        });
    };
    const onScroll = () => follow(true);
    const onResize = () => {
      insets.current = null;
      follow(true);
    };
    const onAnim = (e: Event) => {
      if (e.target instanceof Node && e.target.contains(anchor)) follow(false);
    };
    const onDown = (e: Event) => {
      const t = e.target;
      if (!(t instanceof Node) || ref.current?.contains(t)) return;
      // a glossed run toggles on its own click (a second tap on the word closes, another word moves the bubble)
      if (t instanceof Element && t.closest('[data-gloss-run]')) return;
      close();
    };
    // focus goes back to the run only when the bubble was opened from the keyboard (or holds the focus)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(keyboard);
    };
    const onNav = () => close();
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    document.addEventListener('animationend', onAnim, true);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('hashchange', onNav);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('animationend', onAnim, true);
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onResize);
      window.removeEventListener('hashchange', onNav);
    };
  }, [close, place, keyboard, anchor]);

  const style: CSSProperties = pos
    ? ({ top: pos.top, left: pos.left, '--gl-arrow': `${pos.arrow}px` } as CSSProperties)
    : { top: 0, left: 0, visibility: 'hidden' };

  return (
    <div
      ref={ref}
      id={id}
      role="dialog"
      tabIndex={-1}
      aria-label={`${head} 뜻`}
      className={`gl-pop ${pos?.below ? 'below' : 'above'}`}
      style={style}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        // the bubble lives at the end of <body>: Tab returns to the sentence instead of leaving the page
        if (e.key !== 'Tab') return;
        e.preventDefault();
        close(true);
      }}
    >
      <div className="gl-pop-head">
        <span className="gl-pop-word" lang="en">
          {head}
        </span>
        {say && (
          <button
            type="button"
            className={`gl-pop-say ${playing ? 'playing' : ''}`}
            aria-label={`${head} 발음 듣기`}
            onClick={() => {
              unlockAudio();
              unlockTts();
              setPlaying(true);
              void speak(say, 'en').finally(() => setPlaying(false));
            }}
          >
            <Icon name="speaker" size={20} />
          </button>
        )}
      </div>
      <p className="gl-pop-ko">{entry.ko}</p>
      <span className="gl-pop-arrow" aria-hidden="true" />
    </div>
  );
}
