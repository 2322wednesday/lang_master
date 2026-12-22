// Where an item / mistake comes from (unit, deck set, kana, checkpoint), from ids + the bundled manifest.
import type { MistakeEntry } from '../types/state';
import { findUnitMeta, itemSource, manifest } from '../lib/content';
import { link } from '../lib/router';

/** itemSource() that never throws (unknown id formats → null). */
export function safeSource(itemId: string): ReturnType<typeof itemSource> | null {
  try {
    return itemSource(itemId);
  } catch {
    return null;
  }
}

export const isDeckSetId = (id: string) => /^en-[dt]\d{2}$/.test(id);
export const deckGroupLabel = (setId: string) => (setId.startsWith('en-t') ? 'TOEIC 850' : 'C1 어휘');

export function deckMeta(setId: string) {
  return manifest.en.deck.find((d) => d.id === setId);
}

/** Title of a unit, deck set or checkpoint by its id ("ja-u03", "en-t02", "ja-cp01"). */
export function containerTitle(id: string): string | undefined {
  if (isDeckSetId(id)) return deckMeta(id)?.title;
  if (/^ja-cp\d{2}$/.test(id)) return manifest.ja.checkpoints.find((c) => c.id === id)?.title;
  return findUnitMeta(id)?.title;
}

export interface Origin {
  /** "가나", "TOEIC 850 · 사무실 기본", unit title … */
  label: string;
  href?: string;
  /** container id (unit / deck set) when there is one */
  id?: string;
  type: 'unit' | 'deck' | 'kana';
}

/** Where an item lives, for the item page header and Claude prompts. */
export function itemOrigin(itemId: string): Origin | null {
  const src = safeSource(itemId);
  if (!src) return null;
  if (src.type === 'kana') return { label: '가나', href: '#/kana', type: 'kana' };
  if (src.type === 'deck') {
    const title = deckMeta(src.id)?.title;
    return { label: title ? `${deckGroupLabel(src.id)} · ${title}` : deckGroupLabel(src.id), href: link('/deck', src.id), id: src.id, type: 'deck' };
  }
  return { label: findUnitMeta(src.id)?.title ?? src.id, href: link('/unit', src.id), id: src.id, type: 'unit' };
}

/**
 * "언어·단원" line of the mistake prompt: the unit/deck/kana of the item when it is known,
 * else the unit of an authored exercise ("auth:en-c01-x03"), else "복습".
 */
export function mistakeUnitTitle(m: Pick<MistakeEntry, 'itemId' | 'key'>): string {
  if (m.itemId) {
    const o = itemOrigin(m.itemId);
    if (o && (o.type !== 'unit' || o.label !== o.id)) return o.label;
  }
  const ex = /^auth:((?:en|ja)-[a-z]+\d{2})/.exec(m.key);
  if (ex) {
    const t = containerTitle(ex[1]);
    if (t) return t;
  }
  return '복습';
}
