// Tap-to-gloss index (EN): exact sentence text → the gloss entries of that sentence (GlossEntry, in
// sentence order). lib/content.ts registers a file's `glosses` whenever an EN unit or deck set loads;
// components/GlossText.tsx reads it (TargetText's `gloss` prop, Cloze) and re-renders when entries arrive.
import type { GlossEntry } from '../types/content';
import { placeGlosses, tokenize } from './glossMatch';

const index = new Map<string, readonly GlossEntry[]>();
const listeners = new Set<() => void>();

/** Adds a file's glosses (UnitContent.glosses / DeckSet.glosses). Keys without entries are skipped. */
export function registerGlosses(map: Readonly<Record<string, readonly GlossEntry[] | undefined>> | null | undefined): void {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return;
  let changed = false;
  for (const [text, entries] of Object.entries(map)) {
    if (!text || !Array.isArray(entries) || !entries.length || index.get(text) === entries) continue;
    index.set(text, entries);
    changed = true;
  }
  if (changed) for (const l of [...listeners]) l();
}

/** The entries of a sentence (exact text), or undefined when it has none. */
export function glossesFor(text: string | null | undefined): readonly GlossEntry[] | undefined {
  return text ? index.get(text) : undefined;
}

/** Calls `onChange` whenever entries are registered; returns the unsubscribe function. */
export function subscribeGlosses(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** Tests: forget every registered sentence. */
export function clearGlosses(): void {
  index.clear();
  for (const l of [...listeners]) l();
}

/**
 * Entries for a fill-in sentence ("Let me ___ on this tomorrow.") cut from the example `key` ("Let me
 * circle back on this tomorrow."): the example's entries minus those covering the blanked words, so a
 * word that comes back later in the sentence never borrows the blanked word's meaning. When the sentence
 * is not `key` with one stretch replaced by "___", the entries are returned as they are (the matcher
 * skips the ones that do not fit).
 */
export function clozeEntries(sentence: string, key: string, entries: readonly GlossEntry[]): readonly GlossEntry[] {
  if (key === sentence) return entries;
  const at = sentence.indexOf('___');
  if (at < 0) return entries;
  const head = sentence.slice(0, at);
  const tail = sentence.slice(at + 3);
  const end = key.length - tail.length; // the blank stands for key[at, end)
  if (end <= at || !key.startsWith(head) || !key.endsWith(tail)) return entries;
  const owners = placeGlosses(key, entries).words;
  const blanked = new Set<number>();
  let pos = 0;
  let wi = 0;
  for (const t of tokenize(key)) {
    if (t.word) {
      const e = owners[wi++]?.entry ?? -1;
      if (e >= 0 && pos < end && pos + t.text.length > at) blanked.add(e);
    }
    pos += t.text.length;
  }
  return blanked.size ? entries.filter((_, i) => !blanked.has(i)) : entries;
}
