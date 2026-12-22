// Content loading: the manifest is bundled; unit/deck/kana/checkpoint files are lazy chunks
// (Vite code-splits each JSON, the service worker precaches them for offline use).
import { useEffect, useState } from 'react';
import manifestJson from '../content/manifest.json';
import { KANA_PREFIX, kanaItem } from './items';
import { registerGlosses } from './gloss';
import type { PracticeItemV1 } from '../types/state';
import type {
  CheckpointTest,
  CourseManifest,
  DeckSet,
  Item,
  KanaContent,
  Lang,
  LessonPlan,
  UnitContent,
  UnitMeta,
} from '../types/content';

export const manifest = manifestJson as unknown as CourseManifest;

const unitFiles = import.meta.glob<UnitContent>('../content/*/units/*.json', { import: 'default' });
const deckFiles = import.meta.glob<DeckSet>('../content/en/deck/*.json', { import: 'default' });
const checkpointFiles = import.meta.glob<CheckpointTest>('../content/ja/checkpoints/*.json', { import: 'default' });
const kanaFiles = import.meta.glob<KanaContent>('../content/ja/kana.json', { import: 'default' });
/** practice items added through Claude Code (langmaster.practice.v1 files, one per unit) */
const practiceFiles = import.meta.glob<BundledPractice>('../content/*/practice/*.json', { import: 'default' });

export interface BundledPractice {
  schema: 'langmaster.practice.v1';
  lang: Lang;
  unit_id: string;
  items: PracticeItemV1[];
}

const cache = new Map<string, Promise<unknown>>();
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = load();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

export function unitLang(unitId: string): Lang {
  return unitId.startsWith('ja-') ? 'ja' : 'en';
}

/** EN tap-to-gloss: a loaded unit or deck set adds its sentences' glosses to the index (lib/gloss.ts). */
function withGlosses<T extends UnitContent | DeckSet>(c: T): T {
  registerGlosses(c?.glosses);
  return c;
}

export function loadUnit(unitId: string): Promise<UnitContent> {
  const lang = unitLang(unitId);
  const loader = unitFiles[`../content/${lang}/units/${unitId}.json`];
  if (!loader) return Promise.reject(new Error(`unit not found: ${unitId}`));
  return once(`unit:${unitId}`, () => loader().then(withGlosses));
}

export function loadDeck(setId: string): Promise<DeckSet> {
  const loader = deckFiles[`../content/en/deck/${setId}.json`];
  if (!loader) return Promise.reject(new Error(`deck set not found: ${setId}`));
  return once(`deck:${setId}`, () => loader().then(withGlosses));
}

export function loadCheckpoint(id: string): Promise<CheckpointTest> {
  const loader = checkpointFiles[`../content/ja/checkpoints/${id}.json`];
  if (!loader) return Promise.reject(new Error(`checkpoint not found: ${id}`));
  return once(`cp:${id}`, loader);
}

/** Bundled practice items for a unit (none → null). */
export function loadBundledPractice(unitId: string): Promise<BundledPractice | null> {
  const key = `../content/${unitLang(unitId)}/practice/${unitId}.json`;
  const f = practiceFiles[key];
  return f ? once(`practice:${unitId}`, f) : Promise.resolve(null);
}

export function hasBundledPractice(unitId: string): boolean {
  return `../content/${unitLang(unitId)}/practice/${unitId}.json` in practiceFiles;
}

export function loadKana(): Promise<KanaContent> {
  const loader = kanaFiles['../content/ja/kana.json'];
  if (!loader) return Promise.reject(new Error('kana content not found'));
  return once('kana', loader);
}

export { KANA_PREFIX, kanaItem } from './items';

/** Where an item lives, derived from its id: "ja-u01-w03" → unit ja-u01, "en-d02-w05" → deck en-d02. */
export function itemSource(itemId: string): { type: 'unit' | 'deck' | 'kana'; id: string } {
  if (itemId.startsWith(KANA_PREFIX)) return { type: 'kana', id: 'kana' };
  const m = /^((?:en|ja)-[a-z]\d{2})-/.exec(itemId);
  if (!m) throw new Error(`cannot locate item ${itemId}`);
  return { type: /^en-[dt]\d{2}$/.test(m[1]) ? 'deck' : 'unit', id: m[1] };
}

/** Loads a single item (and caches its container). */
export async function loadItem(itemId: string): Promise<Item | undefined> {
  const src = itemSource(itemId);
  if (src.type === 'kana') {
    const k = await loadKana();
    const c = k.chars.find((x) => `${KANA_PREFIX}${x.char}` === itemId);
    return c && kanaItem(c);
  }
  const container = src.type === 'deck' ? await loadDeck(src.id) : await loadUnit(src.id);
  return container.items.find((i) => i.id === itemId);
}

export async function loadItems(itemIds: string[]): Promise<Map<string, Item>> {
  const out = new Map<string, Item>();
  const results = await Promise.allSettled(itemIds.map((id) => loadItem(id)));
  results.forEach((r, i) => {
    if (r.status === 'fulfilled' && r.value) out.set(itemIds[i], r.value);
  });
  return out;
}

// ---------------------------------------------------------------- manifest helpers

export function allUnits(lang: Lang): UnitMeta[] {
  return manifest[lang].sections.flatMap((s) => s.units);
}

export function findUnitMeta(unitId: string): UnitMeta | undefined {
  return allUnits(unitLang(unitId)).find((u) => u.id === unitId);
}

/** Locate a lesson by id: "ja-u01-l2" → unit "ja-u01", index 1. */
export function findLesson(lessonId: string): { unit: UnitMeta; index: number } | undefined {
  const unitId = lessonId.replace(/-l\d+$/, '');
  const unit = findUnitMeta(unitId);
  if (!unit) return undefined;
  const index = unit.lessons.findIndex((l) => l.id === lessonId);
  return index < 0 ? undefined : { unit, index };
}

export function lessonPlan(unit: UnitContent, lessonId: string): LessonPlan | undefined {
  return unit.lessons.find((l) => l.id === lessonId);
}

// ---------------------------------------------------------------- React hook

export interface Loaded<T> {
  data?: T;
  error?: Error;
  loading: boolean;
}

/** Generic async loader hook: useAsync(() => loadUnit(id), [id]). */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const [state, setState] = useState<Loaded<T>>({ loading: true });
  useEffect(() => {
    let alive = true;
    setState({ loading: true });
    fn().then(
      (data) => alive && setState({ data, loading: false }),
      (error: Error) => alive && setState({ error, loading: false }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}
