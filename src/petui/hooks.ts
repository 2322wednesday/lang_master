// React hooks for the pet screens: the skin in use, page visibility, and the growth "show" that plays
// hatch → evolve → level-up celebrations one after another (Today's missed-celebration replay and the
// result screen use the same sequencer).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { resolveSkin, type Skin } from '../lib/season';
import { growthMessage, type GrowthStep, type PetExpression, type PetStage } from '../pet/pet';
import type { PixelPetMotion } from '../pet/PixelPet';
import { growthTeaser, stageAfterStep, stageBefore } from './model';

/** The skin on screen (same rule App uses for <html data-skin>). `now` follows a screen's clock. */
export function useSkin(now?: number): Skin {
  return useStore((s) => resolveSkin(s.settings, now));
}

/** document.visibilityState === 'visible', kept up to date. */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  useEffect(() => {
    const on = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return visible;
}

/** A celebration to play: its steps (pet.ts GrowthStep, in play order) and the stage shown before them. */
export interface GrowthPlan {
  steps: readonly GrowthStep[];
  start: PetStage;
  /** the cat's name for the lines */
  name: string;
}

export interface GrowthShow {
  /** a step is running or holding its line */
  playing: boolean;
  /** every step has played (also true for an empty plan) */
  finished: boolean;
  /** PixelPet props for the current moment */
  stage: PetStage;
  /** the stage to name in text right now: the old one until a hatch / evolution motion has ended */
  labelStage: PetStage;
  /** steps whose motion has ended (0..steps.length) */
  done: number;
  fromStage?: PetStage;
  motion: PixelPetMotion;
  motionKey: string;
  expression: PetExpression;
  onMotionEnd: () => void;
  /** the current line: a teaser while a hatch / evolution runs, then its message; null without a plan */
  message: string | null;
}

/** How long a step's message stays before the next step starts (readable, also under reduced motion). */
export const STEP_HOLD_MS = 1600;

/** Pause between the hatch line and the naming sheet, so "태어났어요" is seen before the sheet covers it. */
export const NAME_SHEET_DELAY_MS = 1200;

/** A one-shot timer that is cancelled when the component goes away: `later(fn)` runs fn after `ms`. */
export function useLater(ms: number): (fn: () => void) => void {
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return useCallback(
    (fn: () => void) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(fn, ms);
    },
    [ms],
  );
}

interface ShowState {
  plan: GrowthPlan | null;
  /** distinguishes plans that look alike (PixelPet replays a motion only when its key changes) */
  serial: number;
  i: number;
  /** the current step's motion has ended */
  ended: boolean;
  finished: boolean;
}

let serials = 0;
const fresh = (plan: GrowthPlan | null): ShowState => ({ plan, serial: ++serials, i: 0, ended: false, finished: !plan || plan.steps.length === 0 });

/**
 * Plays `plan` step by step: hatch (PixelPet 'hatch'), evolve ('evolve' from the previous stage), level-up
 * ('cheer'). Each step shows a teaser while it runs, then its growthMessage for STEP_HOLD_MS before the next
 * one. `onStep(step, stageAfter)` fires once when a step's motion has ended (persist seenStage there) and
 * `onFinish` once after the last step. A new plan object restarts the show; null shows nothing.
 */
export function useGrowthShow(
  plan: GrowthPlan | null,
  { onStep, onFinish, hold = STEP_HOLD_MS }: { onStep?: (step: GrowthStep, stage: PetStage) => void; onFinish?: () => void; hold?: number } = {},
): GrowthShow {
  const [st, setSt] = useState<ShowState>(() => fresh(plan));
  let cur = st;
  if (st.plan !== plan) {
    cur = fresh(plan);
    setSt(cur); // adjust state while rendering: the new plan starts from its first step
  }
  const cbs = useRef({ onStep, onFinish });
  useEffect(() => {
    cbs.current = { onStep, onFinish };
  });
  const reported = useRef(new WeakMap<GrowthPlan, Set<number | 'end'>>());
  const once = (p: GrowthPlan, k: number | 'end') => {
    let done = reported.current.get(p);
    if (!done) reported.current.set(p, (done = new Set()));
    if (done.has(k)) return false;
    done.add(k);
    return true;
  };

  const onMotionEnd = useCallback(() => {
    setSt((s) => (s.plan && !s.ended && !s.finished ? { ...s, ended: true } : s));
  }, []);

  // a step's motion ended: report it, hold its line, then go on (or finish)
  useEffect(() => {
    const p = cur.plan;
    if (!p || cur.finished || !cur.ended) return;
    const step = p.steps[cur.i];
    if (step && once(p, cur.i)) cbs.current.onStep?.(step, stageAfterStep(step, stageBefore(p.steps, cur.i, p.start)));
    const last = cur.i >= p.steps.length - 1;
    const t = window.setTimeout(
      () => setSt((s) => (s.plan !== p ? s : last ? { ...s, finished: true } : { ...s, i: s.i + 1, ended: false })),
      last ? 0 : hold,
    );
    return () => window.clearTimeout(t);
  }, [cur.plan, cur.i, cur.ended, cur.finished, hold]);

  useEffect(() => {
    const p = cur.plan;
    if (p && p.steps.length && cur.finished && once(p, 'end')) cbs.current.onFinish?.();
  }, [cur.plan, cur.finished]);

  const p = cur.plan;
  if (!p || p.steps.length === 0) {
    const start = p?.start ?? 0;
    return { playing: false, finished: true, stage: start, labelStage: start, done: 0, motion: 'idle', motionKey: 'rest', expression: 'happy', onMotionEnd, message: null };
  }
  const i = Math.min(cur.i, p.steps.length - 1);
  const step = p.steps[i];
  const from = stageBefore(p.steps, i, p.start);
  const to = stageAfterStep(step, from);
  if (cur.finished) {
    return {
      playing: false,
      finished: true,
      stage: to,
      labelStage: to,
      done: p.steps.length,
      motion: 'idle',
      motionKey: 'rest',
      expression: 'happy',
      onMotionEnd,
      message: growthMessage(step, p.name),
    };
  }
  return {
    playing: true,
    finished: false,
    stage: to,
    labelStage: cur.ended ? to : from,
    done: i + (cur.ended ? 1 : 0),
    fromStage: step.kind === 'level' ? undefined : from,
    motion: step.kind === 'hatch' ? 'hatch' : step.kind === 'evolve' ? 'evolve' : 'cheer',
    motionKey: `g${cur.serial}-${i}`,
    expression: 'happy',
    onMotionEnd,
    message: cur.ended ? growthMessage(step, p.name) : growthTeaser(step, p.name),
  };
}
