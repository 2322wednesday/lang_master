// Content loading → Session. Screens call these; builders stay pure (engine/build.ts).
import type { CheckpointTest, DeckSet, Exercise, Item, KanaChar, KanaContent, Lang, UnitContent } from '../types/content';
import type { MistakeEntry, PracticePack } from '../types/state';
import { allUnits, KANA_PREFIX, kanaItem, loadBundledPractice, loadCheckpoint, loadDeck, loadItems, loadKana, loadUnit, unitLang } from '../lib/content';
import { useStore } from '../state/store';
import { learn } from '../lib/srs';
import { appendRevlog, REV_FLAG } from '../lib/revlog';
import { ROUND_SIZE, TIERS } from '../lib/gamify';
import { dayKey } from '../lib/dates';
import { sample } from '../lib/id';
import {
  buildCheckpoint,
  buildDeck,
  buildKanaLesson,
  buildLesson,
  buildListening,
  buildMistakes,
  buildReteach,
  buildReview,
  buildSpeaking,
  buildUnitReview,
  isKanaWordKey,
  kanaLessonParts,
  kanaWordStepFor,
  practiceKeyOf,
  practiceStep,
  practiceSteps,
  type BuildCtx,
  type MistakeSource,
  type ReviewEntry,
} from './build';
import { dueCounts, dueQueue, leechIds } from './plan';
import { nextKanaPart } from './kana';
import type { Session, Step } from './types';

export type ReviewMode = 'all' | 'en' | 'ja' | 'mistakes' | 'kana' | 'listening' | 'speaking' | 'leeches';

/** New words per vocabulary-deck session (말해보카 sessions are short). */
export const DECK_NEW_PER_SESSION = 5;

export function ctxFor(lang: Lang, unit?: Pick<UnitContent, 'showKoPron'>): BuildCtx {
  const s = useStore.getState().settings;
  const koPron = lang === 'ja' && (s.koPronMode === 'always' || (s.koPronMode === 'auto' && !!unit?.showKoPron));
  return { koPron, speaking: s.speaking };
}

async function previousUnitItems(unit: UnitContent): Promise<Item[]> {
  const list = allUnits(unit.lang);
  const i = list.findIndex((u) => u.id === unit.id);
  const prev = i > 0 ? list[i - 1] : undefined;
  if (!prev || prev.pending) return [];
  try {
    return (await loadUnit(prev.id)).items;
  } catch {
    return [];
  }
}

export async function prepareLesson(lessonId: string): Promise<Session> {
  const unit = await loadUnit(lessonId.replace(/-l\d+$/, ''));
  useStore.getState().setLastUnit(unit.lang, unit.id);
  return buildLesson(unit, lessonId, { ...ctxFor(unit.lang, unit), pool: await previousUnitItems(unit) });
}

export async function prepareUnitReview(unitId: string): Promise<Session> {
  const unit = await loadUnit(unitId);
  return buildUnitReview(unit, { ...ctxFor(unit.lang, unit), pool: await previousUnitItems(unit) });
}

/** A kana lesson — a long one in parts: the next part to play comes from progress.kana (engine/kana.ts). */
export async function prepareKana(lessonId: string): Promise<Session> {
  const kana = await loadKana();
  const parts = kanaLessonParts(kana, lessonId).length;
  return buildKanaLesson(kana, lessonId, nextKanaPart(useStore.getState().progress.kana, lessonId, parts));
}

export async function prepareCheckpoint(id: string): Promise<Session> {
  return buildCheckpoint(await loadCheckpoint(id));
}

async function entriesFor(ids: string[]): Promise<ReviewEntry[]> {
  const cards = useStore.getState().cards;
  const items = await loadItems(ids);
  let kana: KanaChar[] | undefined;
  if (ids.some((id) => id.startsWith(KANA_PREFIX))) kana = (await loadKana()).chars;
  const out: ReviewEntry[] = [];
  for (const id of ids) {
    const item = items.get(id);
    if (!item) continue;
    out.push({ item, card: cards[id], kana: id.startsWith(KANA_PREFIX) ? kana?.find((c) => `${KANA_PREFIX}${c.char}` === id) : undefined });
  }
  return out;
}

/** Same-language items the learner already knows, as extra distractors. */
async function knownPool(lang: Lang, exclude: Set<string>, n = 24): Promise<Item[]> {
  const ids = Object.entries(useStore.getState().cards)
    .filter(([id, c]) => c.lang === lang && !exclude.has(id) && !id.startsWith(KANA_PREFIX))
    .map(([id]) => id);
  return [...(await loadItems(sample(ids, n))).values()];
}

/** Picks the review language for "all": the first language in the study order that has due items. */
export function reviewLang(mode: ReviewMode): Lang {
  const s = useStore.getState();
  if (mode === 'en' || mode === 'ja') return mode;
  const due = dueCounts(s.cards);
  return s.settings.langOrder.find((l) => due[l] > 0) ?? s.settings.langOrder[0];
}

export async function prepareReview(mode: ReviewMode, langArg?: Lang): Promise<Session> {
  const s = useStore.getState();
  if (mode === 'mistakes') return prepareMistakes(langArg);
  if (mode === 'leeches') {
    const ids = leechIds(s.cards, langArg).slice(0, 6);
    const entries = await entriesFor(ids);
    const lang = entries[0]?.item.lang ?? 'en';
    return buildReteach(
      entries,
      { ...ctxFor(lang), pool: await knownPool(lang, new Set(ids)) },
      { allKana: entries.some((e) => e.kana) ? (await loadKana()).chars : undefined },
    );
  }
  if (mode === 'listening' || mode === 'speaking') {
    const lang = langArg ?? reviewLang('all');
    const ids = Object.entries(s.cards)
      .filter(([id, c]) => c.lang === lang && c.st === 2 && !id.startsWith(KANA_PREFIX))
      .map(([id]) => id);
    const items = [...(await loadItems(sample(ids, 14))).values()];
    const ctx = { ...ctxFor(lang), pool: await knownPool(lang, new Set(ids.slice(0, 0))) };
    return mode === 'listening' ? buildListening(items, lang, ctx) : buildSpeaking(items, lang, ctx);
  }
  const lang = mode === 'kana' ? 'ja' : reviewLang(mode);
  const now = Date.now();
  const ids = pickRound(dueQueue(s.cards, lang, now, mode === 'kana' ? KANA_PREFIX : undefined), s.cards, ROUND_SIZE);
  const entries = await entriesFor(ids);
  const pool = await knownPool(lang, new Set(ids));
  return buildReview(entries, { ...ctxFor(lang), pool }, {
    lang,
    title: mode === 'kana' ? '가나 복습' : lang === 'ja' ? '일본어 복습' : '영어 복습',
    allKana: entries.some((e) => e.kana) ? (await loadKana()).chars : undefined,
  });
}

/** Takes up to n ids in priority order, keeping confusion partners out of the same round. */
export function pickRound(queue: string[], cards: Record<string, { conf?: string[] }>, n: number): string[] {
  const out: string[] = [];
  const blocked = new Set<string>();
  for (const id of queue) {
    if (out.length >= n) break;
    if (blocked.has(id)) continue;
    out.push(id);
    for (const p of cards[id]?.conf ?? []) blocked.add(p);
  }
  return out;
}

/** Locates an authored exercise by id: unit exercises, dialogue questions, deck sets, checkpoints. */
export async function findExercise(exId: string): Promise<{ ex: Exercise; lang: Lang } | undefined> {
  const m = /^((?:en|ja)-[a-z]+\d{2})/.exec(exId);
  if (!m) return undefined;
  const id = m[1];
  try {
    if (/^en-[dt]\d{2}$/.test(id)) {
      const d: DeckSet = await loadDeck(id);
      const ex = d.exercises?.find((e) => e.id === exId);
      return ex && { ex, lang: 'en' };
    }
    if (/^ja-cp\d{2}$/.test(id)) {
      const t: CheckpointTest = await loadCheckpoint(id);
      for (const sec of t.sections) {
        const ex = sec.questions.find((q) => q.id === exId);
        if (ex) return { ex, lang: 'ja' };
      }
      return undefined;
    }
    const u = await loadUnit(id);
    const ex = u.exercises.find((e) => e.id === exId) ?? u.dialogues.flatMap((d) => d.questions).find((q) => q.id === exId);
    return ex && { ex, lang: unitLang(id) };
  } catch {
    return undefined;
  }
}

/** Kana content, or undefined when it cannot be loaded (those mistakes are skipped, the rest still play). */
async function loadKanaSafe(): Promise<KanaContent | undefined> {
  try {
    return await loadKana();
  } catch {
    return undefined;
  }
}

/** "practice:<unit>:<item id>" → the item's step, from the unit's packs in session order (see practicePacks). */
async function practiceMistakeStep(key: string): Promise<Step | undefined> {
  const ref = practiceKeyOf(key);
  if (!ref) return undefined;
  // the bundled file may be unavailable (offline, not cached yet): the packs on this device still count
  const packs = await practicePacks(ref.unitId).catch(() => localPacks(ref.unitId));
  for (const pack of packs) {
    const it = pack.items.find((x) => x.id === ref.itemId);
    const step = it ? practiceStep(pack, it) : null;
    if (step) return step;
  }
  return undefined;
}

/**
 * 오답 다시 풀기: every open mistake is resolved to what can ask it again — the item (generated steps),
 * the kana character, the authored exercise, or a step rebuilt from a kana-lesson word or a Claude
 * practice item. buildMistakes picks the newest ones that resolved.
 */
export async function prepareMistakes(lang?: Lang): Promise<Session> {
  const s = useStore.getState();
  const open: MistakeEntry[] = s.mistakes.filter((m) => !m.cleared && (!lang || m.lang === lang));
  const sources = new Map<string, MistakeSource>();
  const itemIds = [...new Set(open.map((m) => m.itemId).filter((x): x is string => !!x))];
  const items = await loadItems(itemIds);
  const kana = open.some((m) => isKanaWordKey(m.key) || m.itemId?.startsWith(KANA_PREFIX)) ? await loadKanaSafe() : undefined;
  for (const m of open) {
    if (sources.has(m.key)) continue;
    if (m.key.startsWith('auth:')) sources.set(m.key, { exercise: await findExercise(m.key.slice(5)) });
    else if (practiceKeyOf(m.key)) sources.set(m.key, { step: await practiceMistakeStep(m.key) });
    else if (isKanaWordKey(m.key)) sources.set(m.key, { step: kana ? (kanaWordStepFor(m.key, kana) ?? undefined) : undefined });
    else {
      const item = m.itemId ? items.get(m.itemId) : undefined;
      const char = item?.kind === 'kana' ? kana?.chars.find((c) => `${KANA_PREFIX}${c.char}` === item.id) : undefined;
      sources.set(m.key, { item, kana: char && kana ? { char, all: kana.chars } : undefined });
    }
  }
  const pl = lang ?? open[open.length - 1]?.lang ?? 'en';
  return buildMistakes(open, (m) => sources.get(m.key) ?? {}, { ...ctxFor(pl), pool: [...items.values(), ...(await knownPool(pl, new Set(itemIds)))] }, lang);
}

/** New deck words still in today's quota (TOEIC / 어휘). */
export function deckQuotaLeft(): number {
  const s = useStore.getState();
  const d = s.stats.days[dayKey()];
  return Math.max(0, TIERS[s.settings.goalTier].newDeck - (d?.deckNew ?? 0));
}

/** Vocabulary deck session: new words of the set (today's quota, at most 5 — or `newCount` after "더 배우기") + its due words. */
export async function prepareDeck(setId: string, newCount = Math.min(DECK_NEW_PER_SESSION, deckQuotaLeft())): Promise<Session> {
  const s = useStore.getState();
  const set = await loadDeck(setId);
  const fresh = set.items.filter((i) => !s.cards[i.id]).slice(0, newCount);
  const dueIds = dueQueue(s.cards, 'en', Date.now(), `${setId}-`).slice(0, 10);
  const reviews = await entriesFor(dueIds);
  return buildDeck(set, fresh, reviews, { ...ctxFor('en'), pool: await knownPool('en', new Set(set.items.map((i) => i.id)), 12) });
}

/**
 * Deck triage ("이미 아는 단어 고르기"): words verified as known enter SRS with Easy (≈ 2 months) —
 * or are hidden from reviews entirely when the learner chooses "복습 불필요".
 */
export function applyTriage(setId: string, known: { id: string; hide?: boolean }[], now = Date.now()): void {
  const st = useStore.getState();
  const patch: Record<string, ReturnType<typeof learn>['card']> = {};
  for (const k of known) {
    if (st.cards[k.id]) continue;
    const { card } = learn(k.id, 'deck', 4, now, false);
    patch[k.id] = k.hide ? { ...card, hidden: true } : card;
  }
  st.upsertCards(patch);
  appendRevlog(Object.keys(patch).map((id) => [id, now, 4, 'triage', null, 0, 'L', 0] as const).map((r) => [...r]) as never);
  st.markDeckIntroduced(setId, Object.keys(patch).length);
  st.markTriaged(setId);
  void REV_FLAG;
}

/**
 * Claude practice packs of a unit in the order their items are used: the bundled pack first (added via
 * Claude Code, which also reviews the items), then the packs pasted on this device, newest first. A
 * pasted pack keeps its item ids when it is added to the app, so an id can be in more than one pack:
 * the first one wins (one step per key in a session; the same item for 오답 노트).
 */
async function practicePacks(unitId: string): Promise<PracticePack[]> {
  const bundled = await loadBundledPractice(unitId);
  const local = localPacks(unitId);
  return bundled ? [{ unitId, lang: unitLang(unitId), addedAt: 0, items: bundled.items }, ...local] : local;
}

/** Packs pasted on this device, newest first. */
function localPacks(unitId: string): PracticePack[] {
  return [...(useStore.getState().practice[unitId] ?? [])].sort((a, b) => b.addedAt - a.addedAt);
}

/** Claude practice items for a unit: bundled (added via Claude Code) + pasted on this device. */
export async function preparePractice(unitId: string): Promise<Session> {
  const lang = unitLang(unitId);
  const packs = await practicePacks(unitId);
  const seen = new Set<string>();
  const steps = packs
    .flatMap((p) => practiceSteps(p))
    .filter((st) => {
      if (seen.has(st.key)) return false;
      seen.add(st.key);
      return true;
    });
  return {
    id: `practice:${unitId}`,
    type: 'practice',
    lang,
    title: 'Claude 연습문제',
    steps: sample(steps, 15),
    newItemIds: [],
    reviewItemIds: [],
    unitId,
    xpBase: 0,
    retryWrong: true,
  };
}

export { kanaItem };
