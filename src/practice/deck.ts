// Vocabulary-deck helpers shared by the 연습 tab, 단어장 and set screens.
import { useMemo } from 'react';
import type { CardState } from '../types/state';
import { useStore } from '../state/store';
import { isDue } from '../lib/srs';
import { deckQuotaLeft } from '../engine/prepare';

/** Due reviews a deck session takes at most (mirrors prepareDeck's `dueQueue(...).slice(0, 10)`). */
export const DECK_REVIEW_PER_SESSION = 10;

/**
 * New deck words left in today's quota. deckQuotaLeft() reads the store directly, so this hook
 * subscribes to its inputs (today's stats, goal tier) and recomputes when they — or the clock — change.
 */
export function useDeckQuota(now: number): number {
  const days = useStore((s) => s.stats.days);
  const tier = useStore((s) => s.settings.goalTier);
  return useMemo(() => deckQuotaLeft(), [days, tier, now]);
}

/**
 * Due deck reviews per set ("en-t01" → n) in one pass over the cards — the same filter as
 * dueQueue(cards, 'en', now, setId + '-') without sorting every set's queue.
 */
export function dueBySet(cards: Record<string, CardState>, now: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const [id, c] of Object.entries(cards)) {
    const m = /^(en-[dt]\d{2})-/.exec(id);
    if (!m || c.lang !== 'en' || !isDue(c, now)) continue;
    out.set(m[1], (out.get(m[1]) ?? 0) + 1);
  }
  return out;
}
