// Pieces of the "크리스마스 에디션" skin. Styles: src/styles/skin-christmas.css (".xm-*" classes).
// - applySkin(skin): puts the skin on <html data-skin> and tints the browser chrome; call it from App.
// - <Snowfall/>, <Garland/>, <HolidayRibbon/>: render them only while the Christmas skin is on (the stylesheet
//   also hides them under the default skin). Everything except the ribbon's text is decorative (aria-hidden,
//   no pointer events). Animations are transform/opacity only, pause while the page is hidden and stop under
//   prefers-reduced-motion (CSS: no snowfall at all, lights steady).
// - <SkinPicker/>: the two-card skin choice for Settings › 화면 (previews work under either skin).
import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { dayKey } from '../lib/dates';
import { holidayOf, isHolidaySeason, type Holiday, type Skin } from '../lib/season';

type CssVars = CSSProperties & Record<`--${string}`, string | number>;

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

/** Deterministic pseudo-random numbers (mulberry32): the decoration looks the same on every render. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Sets data-paused on the element while the page is hidden, so its CSS animations stop (battery). */
function usePauseWhenHidden(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof document === 'undefined') return;
    const sync = () => el.toggleAttribute('data-paused', document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [ref]);
}

// ---------------------------------------------------------------- applySkin

/** Page colours of the skins for <meta name="theme-color"> (null = keep index.html's values). Keep them in
 *  step with --bg in skin-christmas.css. */
const THEME_COLOR: Record<Skin, { light: string; dark: string } | null> = {
  default: null,
  christmas: { light: '#fbf8f2', dark: '#0e1714' },
};

/**
 * Shows a skin: <html data-skin="christmas"> (the attribute is removed for the default skin) and the matching
 * <meta name="theme-color"> values (restored for the default skin). Light/dark (data-theme) is independent.
 * Call it before paint so decorations never flash unstyled: useLayoutEffect(() => applySkin(skin), [skin]).
 */
export function applySkin(skin: Skin, doc: Document = document): void {
  const root = doc.documentElement;
  if (skin === 'christmas') root.dataset.skin = skin;
  else root.removeAttribute('data-skin');
  const colors = THEME_COLOR[skin];
  doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    if (meta.dataset.skinBase === undefined) meta.dataset.skinBase = meta.content;
    meta.content = colors ? (/dark/.test(meta.media) ? colors.dark : colors.light) : meta.dataset.skinBase;
  });
}

// ---------------------------------------------------------------- Snowfall

export interface Flake {
  /** left edge, % of the screen width */
  x: number;
  /** px */
  size: number;
  /** seconds from top to bottom */
  fall: number;
  /** seconds (negative: already on the way down at first paint) */
  delay: number;
  /** px of side-to-side drift */
  sway: number;
  /** seconds per drift */
  swayTime: number;
  opacity: number;
  /** a six-armed crystal instead of a soft dot */
  crystal: boolean;
}

export const MIN_FLAKES = 16;
export const MAX_FLAKES = 24;

/** The flakes of <Snowfall/>, spread evenly across the width (every 6th one a crystal). */
export const FLAKES: readonly Flake[] = (() => {
  const r = rng(1225);
  return Array.from({ length: MAX_FLAKES }, (_, i): Flake => {
    const crystal = i % 6 === 5;
    const slot = (i * 7) % MAX_FLAKES; // 7 is coprime with 24: a permutation of the columns
    const fall = crystal ? 17 + r() * 7 : 10 + r() * 9;
    return {
      x: round(((slot + 0.15 + r() * 0.7) / MAX_FLAKES) * 100, 1),
      size: round(crystal ? 10 + r() * 4 : 2.5 + r() * 3.5, 1),
      fall: round(fall, 1),
      delay: round(-r() * fall, 1),
      sway: round(8 + r() * 18, 0),
      swayTime: round(2.4 + r() * 2.2, 1),
      opacity: round(crystal ? 0.55 + r() * 0.25 : 0.55 + r() * 0.4),
      crystal,
    };
  });
})();

/**
 * A light snowfall behind the content: a fixed, full-screen layer portalled into <body> (z-index -1; the skin
 * makes <body> transparent, so flakes drift behind cards and text). No layout shift, no hit-testing,
 * transform-only animations, paused while the page is hidden, not shown at all under reduced motion.
 * Mount it on the Today screen only — never inside a lesson. `count` is clamped to 16–24.
 */
export function Snowfall({ count = 20, className }: { count?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  usePauseWhenHidden(ref);
  const n = Number.isFinite(count) ? Math.max(MIN_FLAKES, Math.min(MAX_FLAKES, Math.round(count))) : 20;
  const layer = (
    <div ref={ref} className={cx('xm-snow', className)} aria-hidden="true">
      {FLAKES.slice(0, n).map((f, i) => (
        <i
          key={i}
          className={f.crystal ? 'xm-flake crystal' : 'xm-flake'}
          style={
            {
              '--x': `${f.x}%`,
              '--s': `${f.size}px`,
              '--t': `${f.fall}s`,
              '--delay': `${f.delay}s`,
              '--sw': `${f.sway}px`,
              '--st': `${f.swayTime}s`,
              '--o': f.opacity,
            } as CssVars
          }
        />
      ))}
    </div>
  );
  return typeof document === 'undefined' ? layer : createPortal(layer, document.body);
}

// ---------------------------------------------------------------- Garland

const SWAGS = 4;
const WIRE_TOP = 3; // px: where the wire hangs from
const WIRE_SAG = 13; // px: how low each swag dips
/** Bulb positions within a swag (0 = left pin, 1 = right pin). */
const BULB_T = [0.15, 0.39, 0.63, 0.87];

/** The wire: SWAGS quadratic swags across a 100-unit-wide, px-high viewBox (stretched to the width). */
export const GARLAND_WIRE = (() => {
  const w = 100 / SWAGS;
  let d = `M0 ${WIRE_TOP}`;
  for (let k = 0; k < SWAGS; k++) d += ` Q${round(w * k + w / 2)} ${WIRE_TOP + 2 * WIRE_SAG} ${round(w * (k + 1))} ${WIRE_TOP}`;
  return d;
})();

export interface Bulb {
  /** % of the width */
  x: number;
  /** px from the top: on the wire */
  y: number;
  /** tilt, degrees */
  r: number;
  /** colour 0 red · 1 gold · 2 green · 3 blue · 4 warm white */
  c: number;
  /** twinkle duration and delay, seconds */
  t: number;
  d: number;
}

export const GARLAND_BULBS: readonly Bulb[] = (() => {
  const r = rng(2412);
  const out: Bulb[] = [];
  for (let k = 0; k < SWAGS; k++) {
    for (const t of BULB_T) {
      const i = out.length;
      // a quadratic swag with its control point mid-way: x is linear in t, y = top + 4·sag·t(1−t)
      const y = WIRE_TOP + 4 * WIRE_SAG * t * (1 - t);
      // hang roughly perpendicular to the wire: tilt left on the way down, right on the way up
      const slope = (4 * WIRE_SAG * (1 - 2 * t)) / 95;
      out.push({
        x: round(((k + t) / SWAGS) * 100),
        y: round(y - 1, 1),
        r: round(((Math.atan(slope) * 180) / Math.PI) * 0.8 + (r() - 0.5) * 8, 0),
        c: i % 5,
        t: round(1.6 + r() * 1.8, 1),
        d: round(-r() * 3, 1),
      });
    }
  }
  return out;
})();

/**
 * A string of softly twinkling lights hung across the top of the Today screen: full-bleed over the .app side
 * padding (16 px), 34 px tall, pulled up into the screen's top padding. First child of <div className="td">.
 */
export function Garland({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  usePauseWhenHidden(ref);
  return (
    <div ref={ref} className={cx('xm-garland', className)} aria-hidden="true">
      <svg className="xm-garland-wire" viewBox="0 0 100 34" preserveAspectRatio="none" focusable="false">
        <path d={GARLAND_WIRE} vectorEffect="non-scaling-stroke" />
      </svg>
      {GARLAND_BULBS.map((b, i) => (
        <i
          key={i}
          className={`xm-bulb c${b.c}`}
          style={{ '--x': `${b.x}%`, '--y': `${b.y}px`, '--r': `${b.r}deg`, '--t': `${b.t}s`, '--d': `${b.d}s` } as CssVars}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- HolidayRibbon

/** Short chip copy for the holidays of lib/season.ts (its HOLIDAY_GREETING lines are too long for the chip). */
const RIBBON_HOLIDAY: Record<Holiday, string> = {
  'christmas-eve': '크리스마스 이브예요',
  christmas: '메리 크리스마스!',
  'new-years-eve': '올해 마지막 날이에요',
  'new-year': '새해 복 많이 받으세요!',
};

/**
 * Text of the greeting chip under the Today date, or null outside the season (Dec 1 – Jan 6 by study day).
 * Holidays follow the KST calendar date like lib/season.ts (Dec 24/25/31, Jan 1); the countdown follows the
 * study day shown in the Today header: "크리스마스까지 D-24" … "D-2", then the holidays, "따뜻한 연말 보내세요"
 * (Dec 26–30) and "새해에도 한 걸음씩" (Jan 2–6).
 */
export function seasonRibbonText(now: number | Date = Date.now()): string | null {
  if (!isHolidaySeason(now)) return null;
  const holiday = holidayOf(now);
  if (holiday) return RIBBON_HOLIDAY[holiday];
  const [, m, d] = dayKey(now).split('-').map(Number);
  if (m === 12) return d < 24 ? `크리스마스까지 D-${25 - d}` : '따뜻한 연말 보내세요';
  return '새해에도 한 걸음씩';
}

const STAR_PATH = 'M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5 1.4-7.1-5.3-5 7.2-.9z';

/**
 * A small greeting chip with a gold star. Without `text` it shows seasonRibbonText(now) — pass the Today
 * screen's `now` (useNow) so it follows the 04:00 rollover — and renders nothing outside the season.
 */
export function HolidayRibbon({
  text,
  now,
  tone = 'red',
  className,
}: {
  text?: string | null;
  now?: number | Date;
  tone?: 'red' | 'green' | 'gold';
  className?: string;
}) {
  const label = text === undefined ? seasonRibbonText(now ?? Date.now()) : text;
  if (!label) return null;
  return (
    <span className={cx('xm-ribbon', tone !== 'red' && tone, className)}>
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
        <path d={STAR_PATH} />
      </svg>
      <span>{label}</span>
    </span>
  );
}

// ---------------------------------------------------------------- SkinSwatch / SkinPicker

/** A 56×40 preview tile of a skin (follows light/dark; works under either skin). */
export function SkinSwatch({ skin, className }: { skin: Skin; className?: string }) {
  return (
    <span className={cx('xm-swatch', skin, className)} aria-hidden="true">
      <i className="xm-swatch-card" />
      <i className="xm-swatch-dot a" />
      <i className="xm-swatch-dot b" />
      <i className="xm-swatch-dot c" />
    </span>
  );
}

const SKIN_OPTIONS: { value: Skin; title: string; desc: string }[] = [
  { value: 'default', title: '기본', desc: '깔끔한 기본 화면' },
  { value: 'christmas', title: '크리스마스', desc: '눈 내리는 연말 에디션' },
];

/**
 * Two-card radio group for Settings › 화면 (same cards as the 학습 순서 picker: ".me-order" in me.css).
 * Usage: <ControlRow stacked title="스킨" desc="…"><SkinPicker value={skin} onChange={…} /></ControlRow>
 */
export function SkinPicker({ value, onChange }: { value: Skin; onChange: (skin: Skin) => void }) {
  return (
    <div className="me-order-grid" role="radiogroup" aria-label="스킨">
      {SKIN_OPTIONS.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            className={cx('me-order', 'xm-skin-opt', on && 'on')}
            onClick={() => onChange(o.value)}
          >
            <SkinSwatch skin={o.value} />
            <span className="me-order-title">{o.title}</span>
            <span className="me-order-desc">{o.desc}</span>
            <span className="me-check" aria-hidden="true">
              {on && <Icon name="check" size={16} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
