// 치즈냥이 pixel pet: an inline 32×32 SVG built from merged pixel runs (data + composition: ./sprites.ts).
// Stages: 0 알 → 1 아기 → 2 어린이 → 3 청소년 (final form). Skins: 기본 / 크리스마스 (Santa hat, green scarf).
// Idle = 1-px breathing dip of the head + random blinks; one-shot motions: cheer, shake, hatch, evolve.
// Animation CSS: ./pet.css. Under prefers-reduced-motion there is no movement; blinks become rare.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  breathRow,
  clampStage,
  composePet,
  eggFrameIndex,
  mergeRuns,
  runsToPaths,
  shadowPath,
  SPRITE_SIZE,
  SPRITES,
  type ColorGrid,
  type EggCrack,
  type SpriteExpression,
  type SpriteSkin,
  type SpriteStage,
} from './sprites';
import './pet.css';

export type PixelPetMotion = 'idle' | 'none' | 'cheer' | 'shake' | 'hatch' | 'evolve';

export interface PixelPetProps {
  stage: SpriteStage;
  expression?: SpriteExpression;
  /** Egg frame for stage 0 (0 = intact … 3 = nearly bursting). */
  eggCrack?: EggCrack;
  skin?: SpriteSkin;
  /** Rendered width and height in CSS px (default 96). */
  size?: number;
  motion?: PixelPetMotion;
  /** Accessible name (aria-label). Default "치즈냥이". */
  title?: string;
  className?: string;
  /** Stage shown before the flash in motion="evolve" (default stage − 1; 0 runs the hatch sequence). */
  fromStage?: SpriteStage;
  /** Change it to replay a one-shot motion while the other props stay the same. */
  motionKey?: string | number;
  /** Called once a one-shot motion (cheer, shake, hatch, evolve) has finished; right away under reduced motion. */
  onMotionEnd?: () => void;
}

/** Durations (ms) of the one-shot motions, for sequencing UI around them. */
export const PET_MOTION_MS = { cheer: 620, shake: 480, hatch: 2300, evolve: 2900 } as const;

const EVOLVE_FLICKER = [260, 220, 190, 160, 130, 110, 95, 80, 70, 60, 60, 60, 60];

type Phase = { show: 'egg' | 'from' | 'to'; silhouette: boolean; cls: string; burst?: boolean };
type PathList = { fill: string; d: string }[];
interface Layers {
  upper: PathList;
  lower: PathList;
  shadow: string;
}

// ---------------------------------------------------------------------------------------------- layer cache
const cache = new Map<string, Layers>();
const CACHE_MAX = 96;

function layersFor(stage: SpriteStage, expression: SpriteExpression, eggCrack: number, skin: SpriteSkin, silhouette: boolean): Layers {
  const crack = stage === 0 ? eggCrack : 0; // the crack only matters for the egg: one cache entry per cat look
  const key = `${stage}|${expression}|${crack}|${skin}|${silhouette ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const grid = composePet({ stage, expression, eggCrack: crack, skin, silhouette });
  const cut = breathRow(stage);
  const layers: Layers = {
    upper: runsToPaths(mergeRuns(grid, 0, cut)),
    lower: runsToPaths(mergeRuns(grid, cut, SPRITE_SIZE)),
    shadow: shadowPath(stage),
  };
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, layers);
  return layers;
}

// Burst of pixel sparkles around the pet for the hatch / evolve reveal.
const BURST: PathList = (() => {
  const grid: ColorGrid = Array.from({ length: SPRITE_SIZE }, () => Array<string | null>(SPRITE_SIZE).fill(null));
  const gold = SPRITES.palette.G;
  const white = SPRITES.palette.W;
  const plus = (x: number, y: number, big: boolean) => {
    grid[y][x] = white;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) grid[y + dy][x + dx] = gold;
    if (big) for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) grid[y + dy][x + dx] = gold;
  };
  plus(4, 9, true);
  plus(27, 7, true);
  plus(3, 21, false);
  plus(28, 19, false);
  plus(10, 3, false);
  plus(22, 3, false);
  return runsToPaths(mergeRuns(grid));
})();

// ---------------------------------------------------------------------------------------------- hooks
function reducedMotionQuery(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => reducedMotionQuery()?.matches ?? false);
  useEffect(() => {
    const mq = reducedMotionQuery();
    if (!mq || typeof mq.addEventListener !== 'function') return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

function firstPhase(motion: PixelPetMotion, stage: SpriteStage, from: number, reduced: boolean): Phase | null {
  if (reduced || stage === 0) return null;
  if (motion === 'hatch' || (motion === 'evolve' && from <= 0)) return { show: 'egg', silhouette: false, cls: 'pp-hatch-wobble' };
  if (motion === 'evolve') return { show: 'from', silhouette: true, cls: 'pp-flicker' };
  return null;
}

// ---------------------------------------------------------------------------------------------- rendering
const Layer = memo(function Layer({ className, paths }: { className: string; paths: PathList }) {
  return (
    <g className={className}>
      {paths.map((p) => (
        <path key={p.fill} fill={p.fill} d={p.d} />
      ))}
    </g>
  );
});

export function PixelPet({
  stage: stageProp,
  expression = 'normal',
  eggCrack = 0,
  skin = 'default',
  size = 96,
  motion = 'idle',
  title = '치즈냥이',
  className,
  fromStage,
  motionKey,
  onMotionEnd,
}: PixelPetProps) {
  // Out-of-range stages (e.g. saved by an older build) draw the nearest stage instead of crashing.
  const stage = clampStage(stageProp);
  const reduced = useReducedMotion();
  const from = fromStage === undefined ? Math.max(0, stage - 1) : clampStage(fromStage);
  const runId = `${motion}|${motionKey ?? ''}|${stage}|${from}`;
  const [timeline, setTimeline] = useState<{ runId: string; phase: Phase | null }>({ runId: '', phase: null });
  // Until the effect below starts this run, show its first frame (no flash of the end state).
  const phase = timeline.runId === runId ? timeline.phase : firstPhase(motion, stage, from, reduced);
  const [blink, setBlink] = useState(false);
  const endRef = useRef(onMotionEnd);
  useEffect(() => {
    endRef.current = onMotionEnd;
  }, [onMotionEnd]);

  // One-shot timelines. Every timer is cleared when the props change or the pet unmounts.
  useEffect(() => {
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    const set = (p: Phase | null) => setTimeline({ runId, phase: p });
    const end = () => {
      set(null);
      endRef.current?.();
    };
    const first = firstPhase(motion, stage, from, reduced);
    set(first);
    if (motion === 'cheer' || motion === 'shake') {
      at(reduced ? 0 : PET_MOTION_MS[motion], () => endRef.current?.());
    } else if (motion === 'hatch' || motion === 'evolve') {
      if (!first) {
        at(0, end);
      } else if (first.show === 'egg') {
        at(1150, () => set({ show: 'egg', silhouette: true, cls: 'pp-flash', burst: true }));
        at(1450, () => set({ show: 'to', silhouette: false, cls: 'pp-pop', burst: true }));
        at(PET_MOTION_MS.hatch, end);
      } else {
        let t = 0;
        EVOLVE_FLICKER.forEach((ms, i) => {
          t += ms;
          const show = i % 2 === 0 ? 'to' : 'from';
          at(t, () => set({ show, silhouette: true, cls: 'pp-flicker' }));
        });
        at((t += 140), () => set({ show: 'to', silhouette: true, cls: 'pp-flash', burst: true }));
        at((t += 300), () => set({ show: 'to', silhouette: false, cls: 'pp-pop', burst: true }));
        at(Math.max(t + 700, PET_MOTION_MS.evolve), end);
      }
    }
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [runId, motion, stage, from, reduced]);

  const alive = motion !== 'none' && !phase;
  const canBlink = alive && stage !== 0 && expression === 'normal';

  // Blinking: every 3–6 s (8–14 s with reduced motion), sometimes a double blink.
  useEffect(() => {
    if (!canBlink) return;
    let timer = 0;
    const later = (ms: number, fn: () => void) => {
      timer = window.setTimeout(fn, ms);
    };
    const cycle = () => {
      const wait = reduced ? 8000 + Math.random() * 6000 : 3000 + Math.random() * 3000;
      later(wait, () => {
        setBlink(true);
        later(130, () => {
          setBlink(false);
          if (!reduced && Math.random() < 0.25) {
            later(140, () => {
              setBlink(true);
              later(120, () => {
                setBlink(false);
                cycle();
              });
            });
          } else cycle();
        });
      });
    };
    cycle();
    return () => {
      window.clearTimeout(timer);
      setBlink(false);
    };
  }, [canBlink, reduced]);

  const shown: SpriteStage = phase ? (phase.show === 'egg' ? 0 : phase.show === 'from' ? (from as SpriteStage) : stage) : stage;
  // Clamped like the drawing, so data-crack (egg rocking speed in pet.css) matches the frame shown.
  const crack = phase?.show === 'egg' ? 3 : eggFrameIndex(eggCrack);
  const expr: SpriteExpression =
    shown === 0 ? 'normal' : phase ? (phase.cls === 'pp-pop' ? 'happy' : 'normal') : canBlink && blink ? 'blink' : expression;
  const silhouette = phase?.silhouette ?? false;
  const layers = useMemo(() => layersFor(shown, expr, crack, skin, silhouette), [shown, expr, crack, skin, silhouette]);

  let motionCls: string;
  if (phase) motionCls = phase.cls;
  else if (motion === 'none') motionCls = 'pp-still';
  else if (motion === 'cheer' || motion === 'shake') motionCls = `pp-idle pp-${motion}`;
  else motionCls = 'pp-idle';
  const cls = ['pixel-pet', shown === 0 ? 'pp-egg' : '', motionCls, className ?? ''].filter(Boolean).join(' ');
  const bodyKey = `${runId}|${phase?.cls ?? ''}|${phase?.show ?? ''}`;

  return (
    <svg
      className={cls}
      width={size}
      height={size}
      viewBox={`0 0 ${SPRITE_SIZE} ${SPRITE_SIZE}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={title}
      data-stage={shown}
      data-crack={shown === 0 ? crack : undefined}
    >
      {layers.shadow && (
        <path key={`shadow|${runId}`} className="pp-shadow" d={layers.shadow} fill={SPRITES.shadow.color} fillOpacity={SPRITES.shadow.opacity} />
      )}
      <g className="pp-body" key={bodyKey}>
        <Layer className="pp-lower" paths={layers.lower} />
        <Layer className="pp-upper" paths={layers.upper} />
      </g>
      {phase?.burst && <Layer key={`burst|${bodyKey}`} className="pp-burst" paths={BURST} />}
    </svg>
  );
}
