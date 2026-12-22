// Session builders: content → Session (ordered Steps). Pure functions (randomized order/choices);
// content loading lives in engine/prepare.ts, applying results in engine/finish.ts.
import type {
  CheckpointTest,
  DeckSet,
  Example,
  Exercise,
  GrammarPoint,
  Item,
  KanaChar,
  KanaContent,
  KanaLesson,
  Lang,
  LessonPlan,
  UnitContent,
} from '../types/content';
import type { CardState, MistakeEntry, PracticeItemV1, PracticePack } from '../types/state';
import { plain, segments } from '../lib/ruby';
import { sample, shuffle } from '../lib/id';
import { kanaItem } from '../lib/items';
import { stageFormat } from '../lib/srs';
import { joinChunks } from './grade';
import { kanaPartTitle, silentKana, soundsSame, splitKanaParts } from './kana';
import type {
  BuildStep,
  Choice,
  ChoiceMode,
  ChoiceStep,
  IntroStep,
  MatchStep,
  Session,
  SessionType,
  SpeakStep,
  Step,
  TextLang,
  TipStep,
  TypeStep,
} from './types';
import { isGraded } from './types';

export interface BuildCtx {
  /** show 한글 발음 hints by default (intro cards, stories, speak steps) */
  koPron: boolean;
  /** include speaking steps */
  speaking: boolean;
  /** extra distractor candidates (e.g. items of the previous unit) */
  pool?: Item[];
}

/** Graded steps per lesson (Duolingo-like length: ~3-5 minutes). */
export const LESSON_MAX_GRADED = 15;
export const LANG_NAME: Record<Lang, string> = { en: '영어', ja: '일본어' };

// ---------------------------------------------------------------- text helpers

const HANGUL = /[\uac00-\ud7a3\u3131-\u318e]/;
const JAPANESE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/;

/** Language of a display string: any Hangul → Korean, else any kana/kanji → Japanese, else English. */
export function detectLang(s: string): TextLang {
  if (HANGUL.test(s)) return 'ko';
  if (JAPANESE.test(s)) return 'ja';
  return 'en';
}

/** Comparison key for de-duplicating choices. */
export function normKey(s: string): string {
  return plain(s)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s.,!?;:'"“”‘’。、！？「」『』（）()〜~…・-]/g, '');
}

/** Text to speak: drops pattern placeholders (〜, ~, (notes)) and expands sb/sth. */
export function audioText(text: string, lang: Lang): string {
  let t = plain(text).replace(/[（(][^）)]*[）)]/g, ' ').replace(/[〜～~]/g, '');
  if (lang === 'en') t = t.replace(/\bsb\b/g, 'someone').replace(/\bsth\b/g, 'something').replace(/\//g, ' or ');
  return t.replace(/\s+/g, ' ').trim();
}

/** EN items with placeholders cannot be typed or blanked verbatim. */
function hasPlaceholder(text: string): boolean {
  return /[〜～~/()（）]|\bsb\b|\bsth\b|\bone's\b|\.\.\.|…/.test(text);
}

/**
 * Cuts ruby markup text at plain-text offsets [start, end). Returns null when a cut would split a
 * ruby group (e.g. blanking half of {日本|にほん}).
 */
export function splitMarkup(text: string, start: number, end: number): [string, string, string] | null {
  let pos = 0;
  let before = '';
  let mid = '';
  let after = '';
  for (const seg of segments(text)) {
    const s0 = pos;
    const s1 = pos + seg.base.length;
    if (seg.rt) {
      const md = `{${seg.base}|${seg.rt}}`;
      if (s1 <= start) before += md;
      else if (s0 >= end) after += md;
      else if (s0 >= start && s1 <= end) mid += md;
      else return null;
    } else {
      const len = seg.base.length;
      const a = Math.min(len, Math.max(0, start - s0));
      const b = Math.min(len, Math.max(0, end - s0));
      before += seg.base.slice(0, a);
      mid += seg.base.slice(a, b);
      after += seg.base.slice(b);
    }
    pos = s1;
  }
  return [before, mid, after];
}

/** The part of an item's text that should appear in sentences ("〜をください" → "をください"). */
function coreText(item: Item): string {
  return item.text.replace(/^[〜～~]\s*/, '').replace(/\s*[〜～~]$/, '');
}

/**
 * Blanks the item inside an example sentence: returns the sentence with "___" and the removed text
 * (ruby markup kept), or null when the item does not appear verbatim.
 */
export function blankOut(exampleText: string, item: Item): { sentence: string; answer: string } | null {
  const core = coreText(item);
  if (item.lang === 'en') {
    if (hasPlaceholder(core)) return null;
    const esc = core.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`(^|[^A-Za-z'])(${esc})(?=$|[^A-Za-z'])`, 'i').exec(exampleText);
    if (!m) return null;
    const i = m.index + m[1].length;
    return { sentence: exampleText.slice(0, i) + '___' + exampleText.slice(i + m[2].length), answer: m[2] };
  }
  const p = plain(core);
  if (!p || /[〜～~]/.test(p)) return null;
  const at = plain(exampleText).indexOf(p);
  if (at < 0) return null;
  const parts = splitMarkup(exampleText, at, at + p.length);
  if (!parts || !parts[1]) return null;
  return { sentence: `${parts[0]}___${parts[2]}`, answer: parts[1] };
}

// ---------------------------------------------------------------- distractors

const sensesCache = new WeakMap<Item, string[]>();

/**
 * Korean senses of a meaning, to spot near-synonyms: "(규정을) 준수하다, (요청에) 응하다" → 준수하다 · 응하다.
 * Senses are split at , ; / (not inside brackets or numbers like 1,000); a leading qualifier in
 * brackets is dropped, a trailing one kept ("안녕하세요(아침 인사)"); one-letter senses are ignored.
 */
export function meaningSenses(meaning: string): string[] {
  return meaning
    .replace(/[（(][^）)]*[）)]/g, (m) => m.replace(/[,，、;；/]/g, '·'))
    .replace(/(\d),(?=\d)/g, '$1')
    .split(/[,，、;；/]/)
    .map((s) =>
      s
        .trim()
        .replace(/^(?:[（(][^）)]*[）)]\s*|[~〜～]\s*)+/, '')
        .replace(/[\s~〜～.…!?'"“”‘’]/g, ''),
    )
    .filter((s) => [...s].length >= 2);
}

function sensesOf(item: Item): string[] {
  let s = sensesCache.get(item);
  if (!s) {
    s = meaningSenses(item.meaning ?? '');
    sensesCache.set(item, s);
  }
  return s;
}

/**
 * Never each other's distractors: one could be a second right answer. Confusables either way
 * (comply with / abide by) and near-synonyms whose Korean meanings share a sense (allocate / allot:
 * 배분하다; move up / expedite: 앞당기다).
 */
export function conflicting(a: Item, b: Item): boolean {
  if (a.confusables?.includes(b.id) || b.confusables?.includes(a.id)) return true;
  const sb = sensesOf(b);
  return sb.length > 0 && sensesOf(a).some((x) => sb.includes(x));
}

/** JA listening: a candidate that sounds like the item would be a second right answer. */
function sameSoundAs(item: Item): ((c: Item) => boolean) | undefined {
  return item.lang === 'ja' ? (c) => soundsSame(item, c) : undefined;
}

/** Same kind / part of speech / similar length first, with some randomness. */
function ranked(target: Item, cands: Item[]): Item[] {
  const len = plain(target.text).length;
  return shuffle(cands)
    .map((c) => ({
      c,
      score:
        (c.kind === target.kind ? 0 : 2) +
        (c.pos && target.pos && c.pos === target.pos ? 0 : 0.5) +
        Math.min(1, Math.abs(plain(c.text).length - len) / Math.max(4, len)) +
        Math.random() * 0.8,
    }))
    .sort((a, b) => a.score - b.score)
    .map((x) => x.c);
}

export interface Opt {
  value: string;
  itemId?: string;
  /** Choice.note / noteLang: what the option shows under it once answered */
  note?: string;
  noteLang?: TextLang;
}

/** The note of a choice that stands for an item (Choice.note): the other side of that item. */
type Side = (i: Item) => Pick<Opt, 'note' | 'noteLang'> | null;

/** a choice showing an item's target text → its Korean meaning */
const meaningNote: Side = (i) => (i.meaning?.trim() ? { note: i.meaning, noteLang: 'ko' } : null);
/** a choice showing a Korean meaning (or a sound) → the item's text (JA keeps its ruby markup) */
const textNote: Side = (i) => (i.text?.trim() ? { note: i.text, noteLang: i.lang } : null);
/** a choice showing a kana character → its sound (한글) */
const soundNote: Side = (i) => (i.koPron?.trim() ? { note: i.koPron, noteLang: 'ko' } : null);
/** a choice showing a reading → the kanji word it spells and its meaning ("店 · 가게") */
const kanjiNote: Side = (i) => {
  const t = plain(i.text);
  if (!t) return null;
  return { note: i.meaning?.trim() ? `${t} · ${i.meaning}` : t, noteLang: 'ja' };
};

/**
 * Adds the note of the item each option stands for (looked up by itemId in `items`). `keepIds: false`
 * drops the item ids afterwards: kana choices never carried them (no confusion pairs between sounds).
 */
function withNotes(opts: Opt[], items: readonly Item[], side: Side, keepIds = true): Opt[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return opts.map((o) => {
    const it = o.itemId ? byId.get(o.itemId) : undefined;
    const n = it ? side(it) : null;
    const out: Opt = n ? { ...o, ...n } : { ...o };
    if (!keepIds) delete out.itemId;
    return out;
  });
}

/** The answer option of an item: its value and note (item id kept unless `keepId` is false). */
function answerOpt(value: string, item: Item, side: Side, keepId = true): Opt {
  return { value, ...(keepId ? { itemId: item.id } : {}), ...side(item) };
}

/**
 * Up to n values of `field` from other pool items (with their item ids), unique and different from the
 * target's. Confusables and near-synonyms of the target are never used (conflicting), nor candidates
 * `exclude` rejects (e.g. ones that sound the same in a listening question).
 */
export function distractorItems(
  target: Item,
  pool: Item[],
  n: number,
  field: (i: Item) => string | undefined,
  exclude?: (cand: Item) => boolean,
): Opt[] {
  const seen = new Set<string>([normKey(field(target) ?? '')]);
  const out: Opt[] = [];
  const cands = pool.filter((p) => p.id !== target.id && p.lang === target.lang && !conflicting(target, p) && !exclude?.(p));
  for (const c of ranked(target, cands)) {
    const v = field(c);
    if (!v) continue;
    const k = normKey(v);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({ value: v, itemId: c.id });
    if (out.length >= n) break;
  }
  return out;
}

export function distractors(target: Item, pool: Item[], n: number, field: (i: Item) => string | undefined, exclude?: (cand: Item) => boolean): string[] {
  return distractorItems(target, pool, n, field, exclude).map((o) => o.value);
}

function choiceSet(answer: Opt | string, others: (Opt | string)[], lang: TextLang): { choices: Choice[]; answer: number } {
  const norm = (o: Opt | string): Opt => (typeof o === 'string' ? { value: o } : o);
  const a = norm(answer);
  const all = shuffle([a, ...others.map(norm)]);
  return {
    choices: all.map((o) => ({ text: o.value, lang, itemId: o.itemId, ...(o.note?.trim() ? { note: o.note, noteLang: o.noteLang ?? 'ko' } : {}) })),
    answer: all.indexOf(a),
  };
}

function uniqueById(items: Item[]): Item[] {
  const m = new Map<string, Item>();
  for (const i of items) if (!m.has(i.id)) m.set(i.id, i);
  return [...m.values()];
}

/** Shortest example (easier to build / speak). */
function shortestExample(item: Item, need?: (e: Example) => boolean): Example | undefined {
  return item.examples.filter((e) => !need || need(e)).sort((a, b) => plain(a.text).length - plain(b.text).length)[0];
}

// ---------------------------------------------------------------- generated steps (one item)

export function introStep(item: Item, showKoPron: boolean): IntroStep {
  return { kind: 'intro', key: `intro:${item.id}`, lang: item.lang, itemIds: [item.id], item, showKoPron };
}

export function tipStep(g: GrammarPoint, lang: Lang): TipStep {
  return { kind: 'tip', key: `tip:${g.id}`, lang, itemIds: [], grammar: g };
}

/** Target text (+audio) → Korean meaning. */
export function meaningStep(item: Item, pool: Item[]): ChoiceStep | null {
  const others = withNotes(distractorItems(item, pool, 3, (i) => i.meaning), pool, textNote);
  if (!others.length) return null;
  const { choices, answer } = choiceSet(answerOpt(item.meaning, item, textNote), others, 'ko');
  return {
    kind: 'choice',
    mode: 'meaning',
    key: `gen:meaning:${item.id}`,
    lang: item.lang,
    itemIds: [item.id],
    instruction: '알맞은 뜻을 고르세요',
    prompt: item.text,
    promptLang: item.lang,
    audio: [audioText(item.text, item.lang)],
    choices,
    answer,
    explanation: item.note,
  };
}

/** Korean meaning → target text. */
export function reverseStep(item: Item, pool: Item[]): ChoiceStep | null {
  const others = withNotes(distractorItems(item, pool, 3, (i) => i.text), pool, meaningNote);
  if (!others.length) return null;
  const { choices, answer } = choiceSet(answerOpt(item.text, item, meaningNote), others, item.lang);
  return {
    kind: 'choice',
    mode: 'reverse',
    key: `gen:reverse:${item.id}`,
    lang: item.lang,
    itemIds: [item.id],
    instruction: `${LANG_NAME[item.lang]}로 어떻게 말할까요?`,
    prompt: item.meaning,
    promptLang: 'ko',
    answerAudio: audioText(item.text, item.lang),
    choices,
    answer,
    explanation: item.note,
  };
}

/** Audio only → which word was it? (never next to a word that sounds the same) */
export function listenStep(item: Item, pool: Item[]): ChoiceStep | null {
  const others = withNotes(distractorItems(item, pool, 3, (i) => i.text, sameSoundAs(item)), pool, meaningNote);
  if (!others.length) return null;
  const { choices, answer } = choiceSet(answerOpt(item.text, item, meaningNote), others, item.lang);
  return {
    kind: 'choice',
    mode: 'listen',
    key: `gen:listen:${item.id}`,
    lang: item.lang,
    itemIds: [item.id],
    instruction: '듣고 알맞은 것을 고르세요',
    prompt: item.text,
    promptLang: item.lang,
    hidePromptUntilAnswered: true,
    audio: [audioText(item.text, item.lang)],
    choices,
    answer,
  };
}

/** Kanji word (no furigana) → kana reading. */
export function kanjiReadStep(item: Item, pool: Item[]): ChoiceStep | null {
  if (item.lang !== 'ja' || !item.reading || !/[\u3400-\u9fff]/.test(plain(item.text))) return null;
  const kanjiPool = pool.filter((p) => /[\u3400-\u9fff]/.test(plain(p.text)));
  const others = withNotes(distractorItems(item, kanjiPool.length >= 4 ? kanjiPool : pool, 3, (i) => i.reading), pool, kanjiNote);
  if (!others.length) return null;
  const { choices, answer } = choiceSet(answerOpt(item.reading, item, kanjiNote), others, 'ja');
  return {
    kind: 'choice',
    mode: 'kanji-read',
    key: `gen:kanji-read:${item.id}`,
    lang: 'ja',
    itemIds: [item.id],
    instruction: '읽는 법을 고르세요',
    prompt: plain(item.text),
    promptLang: 'ja',
    answerAudio: audioText(item.text, 'ja'),
    choices,
    answer,
    explanation: [item.hanja, item.meaning].filter(Boolean).join(' · '),
  };
}

/** Example sentence with the item blanked → pick the item. */
export function fillStep(item: Item, pool: Item[]): ChoiceStep | null {
  for (const ex of shuffle(item.examples)) {
    const b = blankOut(ex.text, item);
    if (!b) continue;
    const others = withNotes(
      distractorItems(item, pool, 3, (i) => {
        const c = coreText(i);
        return i.lang === 'en' && hasPlaceholder(c) ? undefined : c;
      }),
      pool,
      meaningNote,
    );
    if (!others.length) return null;
    const { choices, answer } = choiceSet(answerOpt(b.answer, item, meaningNote), others, item.lang);
    return {
      kind: 'choice',
      mode: 'fill',
      key: `gen:fill:${item.id}`,
      lang: item.lang,
      itemIds: [item.id],
      instruction: '빈칸에 알맞은 말을 고르세요',
      sentence: b.sentence,
      // the revealed sentence borrows the example's tap-to-gloss entries (the blanked word's entry is skipped)
      ...(item.lang === 'en' ? { glossKey: ex.text } : {}),
      translation: ex.translation,
      answerAudio: audioText(ex.text, item.lang),
      choices,
      answer,
      explanation: item.note,
    };
  }
  return null;
}

/** Word bank from an example's chunks; listen=true makes it a dictation. */
export function buildFromExample(
  ex: Example,
  lang: Lang,
  itemIds: string[],
  pool: Item[],
  key: string,
  listen = false,
): BuildStep | null {
  const chunks = ex.chunks;
  if (!chunks || chunks.length < 2) return null;
  const used = new Set(chunks.map(normKey));
  const cands: string[] = [];
  for (const p of shuffle(pool)) {
    if (p.lang !== lang) continue;
    for (const e of p.examples) for (const c of e.chunks ?? []) cands.push(c);
  }
  const extra: string[] = [];
  for (const c of cands) {
    const k = normKey(c);
    if (!k || used.has(k)) continue;
    used.add(k);
    extra.push(c);
    if (extra.length >= (chunks.length <= 3 ? 2 : 3)) break;
  }
  return {
    kind: 'build',
    key,
    lang,
    itemIds,
    instruction: listen ? '듣고 문장을 완성하세요' : '문장을 완성하세요',
    prompt: listen ? ex.text : ex.translation,
    promptLang: listen ? lang : 'ko',
    audio: listen ? [audioText(ex.text, lang)] : undefined,
    listenOnly: listen || undefined,
    bank: shuffle([...chunks, ...extra]),
    answers: [chunks],
    translation: ex.translation,
  };
}

export function buildStep(item: Item, pool: Item[], listen = false): BuildStep | null {
  const ex = shortestExample(item, (e) => (e.chunks?.length ?? 0) >= 2);
  if (!ex) return null;
  return buildFromExample(ex, item.lang, [item.id], pool, `gen:${listen ? 'dictation' : 'build'}:${item.id}`, listen);
}

function hintFor(answer: string): string {
  return answer
    .split(/\s+/)
    .map((w) => w[0] + w.slice(1).replace(/[A-Za-z]/g, '_'))
    .join(' ');
}

/** EN only: type the expression (cloze in an example when possible). */
export function typeStep(item: Item): TypeStep | null {
  if (item.lang !== 'en') return null;
  for (const ex of shuffle(item.examples)) {
    const b = blankOut(ex.text, item);
    if (!b) continue;
    return {
      kind: 'type',
      key: `gen:type:${item.id}`,
      lang: 'en',
      itemIds: [item.id],
      instruction: '빈칸에 알맞은 표현을 입력하세요',
      prompt: item.meaning,
      sentence: b.sentence,
      glossKey: ex.text,
      translation: ex.translation,
      answerAudio: audioText(ex.text, 'en'),
      answers: [b.answer],
      hint: hintFor(b.answer),
      explanation: item.note,
    };
  }
  if (hasPlaceholder(item.text)) return null;
  return {
    kind: 'type',
    key: `gen:type:${item.id}`,
    lang: 'en',
    itemIds: [item.id],
    instruction: '영어로 입력하세요',
    prompt: item.meaning,
    answerAudio: audioText(item.text, 'en'),
    answers: [item.text],
    hint: hintFor(item.text),
    explanation: item.note,
  };
}

/**
 * Speaking card (self-checked). Early Japanese units (한글 발음 shown) shadow the sentence;
 * otherwise the learner recalls it from the Korean meaning.
 */
export function speakStep(item: Item, ctx: BuildCtx, mode?: SpeakStep['mode']): SpeakStep | null {
  if (!ctx.speaking || item.kind === 'kana') return null;
  const ex = shortestExample(item);
  const useEx = !!ex && plain(ex.text).length <= 60;
  const text = useEx ? ex!.text : item.text;
  if (hasPlaceholder(plain(text))) return null;
  const m = mode ?? (item.lang === 'ja' && ctx.koPron ? 'shadow' : 'recall');
  return {
    kind: 'speak',
    mode: m,
    key: `gen:speak:${item.id}`,
    lang: item.lang,
    itemIds: [item.id],
    instruction: m === 'shadow' ? '듣고 따라 말해 보세요' : `${LANG_NAME[item.lang]}로 말해 보세요`,
    text,
    translation: useEx ? ex!.translation : item.meaning,
    koPron: ctx.koPron ? (useEx ? ex!.koPron : item.koPron) : undefined,
  };
}

/** Audio only → Korean meaning (말해보카/Duolingo "듣고 뜻 고르기"); the text appears after answering. */
export function listenMeaningStep(item: Item, pool: Item[]): ChoiceStep | null {
  // a homophone's meaning would be right too
  const others = withNotes(distractorItems(item, pool, 3, (i) => i.meaning, sameSoundAs(item)), pool, textNote);
  if (!others.length) return null;
  const { choices, answer } = choiceSet(answerOpt(item.meaning, item, textNote), others, 'ko');
  return {
    kind: 'choice',
    mode: 'listen',
    key: `gen:listen-meaning:${item.id}`,
    lang: item.lang,
    itemIds: [item.id],
    instruction: '잘 듣고 알맞은 뜻을 고르세요',
    prompt: item.text,
    promptLang: item.lang,
    hidePromptUntilAnswered: true,
    audio: [audioText(item.text, item.lang)],
    choices,
    answer,
    explanation: item.note,
  };
}

/**
 * EN pitfalls (✗ → ✓): pick the natural sentence. The two sentences show the pair's `rightKo` / `wrongKo`
 * once answered when the content has them; otherwise no line (the feedback's ✗ / ✓ / why explains the pair).
 */
export function pitfallStep(item: Item): ChoiceStep | null {
  const p = item.avoid?.find((a) => a.wrong && a.right);
  if (!p) return null;
  const opt = (value: string, ko: unknown): Opt => (typeof ko === 'string' && ko.trim() ? { value, note: ko.trim(), noteLang: 'ko' } : { value });
  const { choices, answer } = choiceSet(opt(p.right, p.rightKo), [opt(p.wrong, p.wrongKo)], item.lang);
  return {
    kind: 'choice',
    mode: 'fix',
    key: `gen:pitfall:${item.id}`,
    lang: item.lang,
    itemIds: [item.id],
    format: 'guided',
    instruction: '더 자연스러운 문장을 고르세요',
    answerAudio: audioText(p.right, item.lang),
    choices,
    answer,
    explanation: `✗ ${p.wrong}\n✓ ${p.right}\n${p.why}`,
  };
}

/** Kana morae for tiles: small ゃゅょぁぃぅぇぉっ / ャュョァィゥェォッ and ー stay with the previous kana. */
export function morae(word: string): string[] {
  const out: string[] = [];
  for (const ch of word) {
    if (/[ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ]/.test(ch) && out.length) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}

/** Spell a word with kana tiles (J04) — the Japanese replacement for typing. */
export function kanaSpellStep(
  word: { id: string; text: string; meaning: string },
  known: string[],
  key = `gen:kana-spell:${word.id}`,
  itemIds: string[] = [],
): BuildStep | null {
  const tiles = morae(plain(word.text));
  if (tiles.length < 2 || tiles.length > 7) return null;
  const used = new Set(tiles);
  const extra = shuffle(known.filter((k) => !used.has(k))).slice(0, Math.min(3, Math.max(2, 8 - tiles.length)));
  return {
    kind: 'build',
    key,
    lang: 'ja',
    itemIds,
    instruction: '듣고 가나로 써 보세요',
    prompt: word.meaning,
    promptLang: 'ko',
    audio: [audioText(word.text, 'ja')],
    bank: shuffle([...tiles, ...extra]),
    answers: [tiles],
    translation: word.meaning,
  };
}

export function matchStep(items: Item[], key: string): MatchStep | null {
  const seenL = new Set<string>();
  const seenR = new Set<string>();
  const picked: Item[] = [];
  const pairs: MatchStep['pairs'] = [];
  for (const it of items) {
    const right = it.kind === 'kana' ? (it.koPron ?? it.romaji ?? '') : it.meaning;
    const l = normKey(it.text);
    const r = normKey(right);
    if (!l || !r || seenL.has(l) || seenR.has(r)) continue;
    // near-synonyms side by side would make the pairing ambiguous
    if (picked.some((p) => conflicting(p, it))) continue;
    picked.push(it);
    seenL.add(l);
    seenR.add(r);
    pairs.push({ id: it.id, left: it.text, leftLang: it.lang, right, rightLang: 'ko' });
    if (pairs.length >= 5) break;
  }
  if (pairs.length < 3) return null;
  return { kind: 'match', key, lang: items[0].lang, itemIds: pairs.map((p) => p.id), instruction: '짝을 맞추세요', pairs };
}

// ---------------------------------------------------------------- kana steps

function kanaPool(chars: KanaChar[]): Item[] {
  return chars.map(kanaItem);
}

// Explanations name the 한글 sound only: romaji belongs on kana cards (intro card, kana chart), not in
// quiz feedback (SPEC §5).

/** Kana → sound; distractors prefer confusable characters and the same row. */
export function kanaReadStep(c: KanaChar, all: KanaChar[]): ChoiceStep | null {
  const item = kanaItem(c);
  const near = all.filter((x) => x.char !== c.char && x.script === c.script && (c.confusables?.includes(x.char) || x.row === c.row));
  const pool = kanaPool([...near, ...all.filter((x) => x.script === c.script)]);
  // each sound shows its kana once answered (시 → し)
  const others = withNotes(distractorItems(item, pool, 3, (i) => i.koPron), pool, textNote, false);
  if (!others.length) return null;
  const { choices, answer } = choiceSet(answerOpt(c.koPron, item, textNote, false), others, 'ko');
  return {
    kind: 'choice',
    mode: 'kana-read',
    key: `gen:kana-read:${item.id}`,
    lang: 'ja',
    itemIds: [item.id],
    instruction: '어떻게 읽을까요?',
    prompt: c.char,
    promptLang: 'ja',
    // っ / ー make no sound on their own: nothing to play
    answerAudio: silentKana(c.char) ? undefined : c.char,
    choices,
    answer,
    explanation: `${c.char} = ${c.koPron}${c.mnemonic ? ` — ${c.mnemonic}` : ''}`,
  };
}

/**
 * Sound → kana. None for kana that make no sound on their own (っ, ッ, ー); the choices never hold a
 * character that sounds the same as the answer (お/を, じ/ぢ, ず/づ, えい/ええ, おう/おお, ヘ/へ …) or a silent one.
 */
export function kanaListenStep(c: KanaChar, all: KanaChar[]): ChoiceStep | null {
  if (silentKana(c.char)) return null;
  const item = kanaItem(c);
  const conf = all.filter((x) => c.confusables?.includes(x.char));
  const same = all.filter((x) => x.script === c.script);
  const pool = kanaPool([...conf, ...same]);
  // each kana shows its sound once answered (し → 시)
  const others = withNotes(
    distractorItems(item, pool, 3, (i) => i.text, (x) => silentKana(x.text) || soundsSame(item, x)),
    pool,
    soundNote,
    false,
  );
  if (!others.length) return null;
  const { choices, answer } = choiceSet(answerOpt(c.char, item, soundNote, false), others, 'ja');
  return {
    kind: 'choice',
    mode: 'kana-listen',
    key: `gen:kana-listen:${item.id}`,
    lang: 'ja',
    itemIds: [item.id],
    instruction: '듣고 알맞은 글자를 고르세요',
    prompt: c.char,
    promptLang: 'ja',
    hidePromptUntilAnswered: true,
    audio: [c.char],
    choices,
    answer,
    explanation: `${c.char} = ${c.koPron}`,
  };
}

/** Practice words of a kana lesson as items (ids "<lesson id>-word<n>"). They never enter SRS: no item ids on their steps. */
export function kanaLessonWords(lesson: KanaLesson): Item[] {
  return lesson.words.map((w, i) => ({
    id: `${lesson.id}-word${i + 1}`,
    lang: 'ja',
    kind: 'word',
    text: w.text,
    meaning: w.meaning,
    koPron: w.koPron,
    reading: w.text,
    examples: [],
  }));
}

/** Kana-lesson word → how it is read (한글); distractors are the lesson's other words. */
export function kanaWordReadStep(w: Item, words: Item[]): ChoiceStep | null {
  const others = withNotes(distractorItems(w, words, 3, (i) => i.koPron), words, textNote, false);
  if (!others.length) return null;
  const { choices, answer } = choiceSet(answerOpt(w.koPron ?? '', w, textNote, false), others, 'ko');
  return {
    kind: 'choice',
    mode: 'kana-read',
    key: `gen:kana-word:${w.id}`,
    lang: 'ja',
    itemIds: [],
    instruction: '이 단어는 어떻게 읽을까요?',
    prompt: w.text,
    promptLang: 'ja',
    answerAudio: w.text,
    choices,
    answer,
    explanation: `${w.text} (${w.koPron}) = ${w.meaning}`,
  };
}

/** Heard kana-lesson word → which word it was (never next to a word that sounds the same). */
export function kanaWordListenStep(w: Item, words: Item[]): ChoiceStep | null {
  const others = withNotes(distractorItems(w, words, 3, (i) => i.text, (x) => soundsSame(w, x)), words, meaningNote, false);
  if (!others.length) return null;
  const { choices, answer } = choiceSet(answerOpt(w.text, w, meaningNote, false), others, 'ja');
  return {
    kind: 'choice',
    mode: 'listen',
    key: `gen:kana-word-listen:${w.id}`,
    lang: 'ja',
    itemIds: [],
    instruction: '듣고 알맞은 단어를 고르세요',
    prompt: w.text,
    promptLang: 'ja',
    hidePromptUntilAnswered: true,
    audio: [w.text],
    choices,
    answer,
    explanation: `${w.text} (${w.koPron}) = ${w.meaning}`,
  };
}

/** A kana lesson's own characters and the same-script characters taught before it. */
export function kanaLessonChars(kana: KanaContent, lesson: KanaLesson): { chars: KanaChar[]; earlier: KanaChar[] } {
  const idx = kana.lessons.indexOf(lesson);
  const find = (ch: string) => kana.chars.find((k) => k.char === ch && k.script === lesson.script) ?? kana.chars.find((k) => k.char === ch);
  const chars = lesson.chars.map(find).filter((c): c is KanaChar => !!c);
  const earlier = kana.lessons
    .slice(0, Math.max(0, idx))
    .filter((l) => l.script === lesson.script)
    .flatMap((l) => l.chars)
    .map(find)
    .filter((c): c is KanaChar => !!c);
  return { chars, earlier };
}

const KANA_WORD_KEY = /^gen:(kana-word|kana-word-listen|kana-spell):(.+)-word(\d+)$/;

/** Key of a kana-lesson word step (reading, listening or spelling a practice word). */
export function isKanaWordKey(key: string): boolean {
  return KANA_WORD_KEY.test(key);
}

/** Rebuilds a kana-lesson word step from its key (오답 노트 re-drills); null when the word is gone. */
export function kanaWordStepFor(key: string, kana: KanaContent): Step | null {
  const m = KANA_WORD_KEY.exec(key);
  if (!m) return null;
  const lesson = kana.lessons.find((l) => l.id === m[2]);
  if (!lesson) return null;
  const words = kanaLessonWords(lesson);
  const w = words[Number(m[3]) - 1];
  if (!w) return null;
  if (m[1] === 'kana-word') return kanaWordReadStep(w, words);
  if (m[1] === 'kana-word-listen') return kanaWordListenStep(w, words);
  const { chars, earlier } = kanaLessonChars(kana, lesson);
  return kanaSpellStep(w, [...earlier, ...chars].map((c) => c.char));
}

// ---------------------------------------------------------------- authored exercises

/**
 * Authored choices in random order. `notes` (Exercise.choicesKo / practice choices_ko: the Korean meaning of
 * each choice, same order) travel with their choice; "" = no note. Notes whose count does not match the
 * choices are ignored as a whole (they could not be paired safely).
 */
function shuffled(choices: string[], answer: number, notes?: readonly unknown[]): { choices: Choice[]; answer: number } {
  const paired = Array.isArray(notes) && notes.length === choices.length ? notes : null;
  const order = shuffle(choices.map((_, i) => i));
  return {
    choices: order.map((i) => {
      const c: Choice = { text: choices[i], lang: detectLang(choices[i]) };
      const n = paired?.[i];
      if (typeof n === 'string' && n.trim()) {
        c.note = n.trim();
        c.noteLang = 'ko';
      }
      return c;
    }),
    answer: order.indexOf(answer),
  };
}

/**
 * Authored exercise → Step (choices shuffled). `mode` overrides the default for mcq (e.g. story
 * questions). The instruction line is the exercise's own Korean `instruction`, else the caller's (a
 * checkpoint section's), else a default for the type.
 */
export function fromExercise(ex: Exercise, lang: Lang, opts: { mode?: ChoiceMode; section?: string; passage?: string; instruction?: string } = {}): Step {
  const base = { key: `auth:${ex.id}`, lang, itemIds: ex.itemIds ?? [], section: opts.section };
  const own = ex.instruction?.trim() || opts.instruction;
  switch (ex.type) {
    case 'mcq': {
      const { choices, answer } = shuffled(ex.choices, ex.answer, ex.choicesKo);
      const pl = detectLang(ex.prompt);
      return {
        kind: 'choice',
        ...base,
        mode: ex.promptAudio ? 'listen' : (opts.mode ?? 'test'),
        instruction: own ?? (ex.promptAudio ? '듣고 답하세요' : pl === 'ko' ? '' : '알맞은 답을 고르세요'),
        prompt: ex.prompt,
        promptLang: pl,
        passage: opts.passage,
        audio: ex.promptAudio ? [audioText(ex.promptAudio, lang)] : undefined,
        transcript: ex.promptAudio ? [ex.promptAudio] : undefined,
        choices,
        answer,
        explanation: ex.explanation,
      };
    }
    case 'fill': {
      const { choices, answer } = shuffled(ex.choices, ex.answer, ex.choicesKo);
      return {
        kind: 'choice',
        ...base,
        mode: 'fill',
        instruction: own ?? '빈칸에 알맞은 말을 고르세요',
        sentence: ex.sentence,
        translation: ex.translation,
        passage: opts.passage,
        answerAudio: audioText(ex.sentence.replace('___', ex.choices[ex.answer]), lang),
        choices,
        answer,
        explanation: ex.explanation,
      };
    }
    case 'respond': {
      const { choices, answer } = shuffled(ex.choices, ex.answer, ex.choicesKo);
      return {
        kind: 'choice',
        ...base,
        mode: 'respond',
        instruction: own ?? '가장 알맞은 대답을 고르세요',
        situation: ex.situation,
        prompt: ex.line,
        promptLang: lang,
        audio: [audioText(ex.line, lang)],
        choices,
        answer,
        explanation: ex.explanation,
      };
    }
    case 'fix': {
      const { choices, answer } = shuffled(ex.choices, ex.answer, ex.choicesKo);
      return {
        kind: 'choice',
        ...base,
        mode: 'fix',
        instruction: own ?? '',
        prompt: ex.prompt,
        promptLang: detectLang(ex.prompt),
        quote: ex.wrong,
        answerAudio: audioText(ex.choices[ex.answer], lang),
        choices,
        answer,
        explanation: ex.explanation,
      };
    }
    case 'order': {
      const choices = shuffle(ex.pieces);
      const blanks = [0, 1, 2, 3].map((i) => (i === ex.star ? '＿★＿' : '＿＿＿'));
      return {
        kind: 'choice',
        ...base,
        mode: 'test',
        instruction: own ?? '★에 들어갈 것을 고르세요',
        prompt: `${ex.before} ${blanks.join(' ')} ${ex.after}`,
        promptLang: lang,
        translation: ex.translation,
        answerAudio: audioText(`${ex.before}${ex.pieces.join('')}${ex.after}`, lang),
        choices: choices.map((text) => ({ text, lang })),
        answer: choices.indexOf(ex.pieces[ex.star]),
        explanation: ex.explanation ?? `정답 순서: ${ex.before}${ex.pieces.join(' / ')}${ex.after}`,
      };
    }
    case 'listen': {
      const { choices, answer } = shuffled(ex.choices, ex.answer, ex.choicesKo);
      return {
        kind: 'choice',
        ...base,
        mode: 'listen',
        instruction: own ?? '듣고 답하세요',
        prompt: ex.question,
        promptLang: detectLang(ex.question),
        audio: ex.audio.map((a) => audioText(a, lang)),
        transcript: ex.audio,
        choices,
        answer,
        explanation: ex.explanation,
      };
    }
    case 'build': {
      return {
        kind: 'build',
        ...base,
        instruction: own ?? '문장을 완성하세요',
        prompt: ex.prompt,
        promptLang: detectLang(ex.prompt),
        bank: shuffle([...ex.answer, ...ex.distractors]),
        answers: [ex.answer, ...(ex.alternatives ?? [])],
        explanation: ex.explanation,
      };
    }
  }
}

// ---------------------------------------------------------------- composition helpers

type Gen = () => Step | null;

/** First n non-null steps from generators, keeping variety (at most one per mode). */
function pickSteps(gens: Gen[], n: number): Step[] {
  const out: Step[] = [];
  const modes = new Set<string>();
  for (const g of gens) {
    if (out.length >= n) break;
    const s = g();
    if (!s) continue;
    const m = s.kind === 'choice' ? s.mode : s.kind;
    if (modes.has(m)) continue;
    modes.add(m);
    out.push(s);
  }
  return out;
}

/** Immediately after an intro card: easy recognition. */
export function recognitionStep(item: Item, pool: Item[]): Step | null {
  if (item.kind === 'kanji') return kanjiReadStep(item, pool) ?? meaningStep(item, pool);
  return meaningStep(item, pool) ?? listenStep(item, pool);
}

/** Later in a lesson: production / listening, varied by language and kind. */
export function productionSteps(item: Item, pool: Item[], ctx: BuildCtx, n: number): Step[] {
  let gens: Gen[];
  if (item.kind === 'kanji') gens = [() => reverseStep(item, pool), () => kanjiReadStep(item, pool)];
  else if (item.lang === 'ja')
    gens = shuffle<Gen>([() => buildStep(item, pool), () => reverseStep(item, pool), () => fillStep(item, pool)]).concat([
      () => listenMeaningStep(item, pool),
      () => (/[\u3400-\u9fff]/.test(plain(item.text)) ? kanjiReadStep(item, pool) : null),
      () => speakStep(item, ctx),
    ]);
  else
    gens = shuffle<Gen>([() => fillStep(item, pool), () => typeStep(item), () => buildStep(item, pool), () => pitfallStep(item)]).concat([
      () => reverseStep(item, pool),
      () => speakStep(item, ctx),
    ]);
  return pickSteps(gens, n);
}

/**
 * One step for a due item, by stage ladder (slow stability S): recognition while learning or S < 4 d,
 * guided recall while S < 21 d, free recall / speaking after. Kana and kanji stay recognition-type.
 */
export function reviewStep(item: Item, pool: Item[], ctx: BuildCtx, card?: CardState): Step | null {
  const stage = card ? stageFormat(card) : 'recog';
  let gens: Gen[];
  if (item.kind === 'kanji') gens = shuffle<Gen>([() => kanjiReadStep(item, pool), () => reverseStep(item, pool)]);
  else if (stage === 'recog')
    gens = shuffle<Gen>([() => listenMeaningStep(item, pool), () => meaningStep(item, pool), () => (item.lang === 'ja' ? listenStep(item, pool) : fillStep(item, pool))]);
  else if (stage === 'guided')
    gens =
      item.lang === 'ja'
        ? shuffle<Gen>([() => reverseStep(item, pool), () => buildStep(item, pool), () => fillStep(item, pool), () => buildStep(item, pool, true)])
        : shuffle<Gen>([() => fillStep(item, pool), () => reverseStep(item, pool), () => buildStep(item, pool), () => pitfallStep(item)]);
  else
    gens =
      item.lang === 'ja'
        ? shuffle<Gen>([() => buildStep(item, pool), () => buildStep(item, pool, true), () => speakStep(item, ctx, 'recall')])
        : shuffle<Gen>([() => typeStep(item), () => typeStep(item), () => speakStep(item, ctx, 'recall')]);
  gens.push(() => reverseStep(item, pool), () => meaningStep(item, pool), () => listenStep(item, pool));
  return pickSteps(gens, 1)[0] ?? null;
}

/** Spreads b and c between the elements of a (keeps a's order). */
function interleave<T>(a: T[], ...rest: T[][]): T[] {
  const others = shuffle(rest.flat());
  if (!a.length) return others;
  const out: T[] = [];
  const per = Math.ceil(others.length / a.length);
  a.forEach((x, i) => {
    out.push(x, ...others.slice(i * per, (i + 1) * per));
  });
  return out;
}

function countGraded(steps: Step[]): number {
  return steps.filter(isGraded).length;
}

function session(type: SessionType, lang: Lang, title: string, steps: Step[], extra: Partial<Session> = {}): Session {
  return {
    id: `${type}:${extra.lessonId ?? extra.unitId ?? extra.deckSetId ?? extra.checkpointId ?? extra.kanaLessonId ?? lang}`,
    type,
    lang,
    title,
    steps,
    newItemIds: [],
    reviewItemIds: [],
    xpBase: 10,
    retryWrong: true,
    ...extra,
  };
}

// ---------------------------------------------------------------- lesson / story / unit review

export function buildLesson(unit: UnitContent, lessonId: string, ctx: BuildCtx): Session {
  const plan = unit.lessons.find((l) => l.id === lessonId);
  if (!plan) throw new Error(`lesson not found: ${lessonId}`);
  if (plan.dialogue) return buildStory(unit, plan, ctx);
  const byId = new Map(unit.items.map((i) => [i.id, i]));
  const idx = unit.lessons.indexOf(plan);
  const fresh = plan.newItems.map((id) => byId.get(id)).filter((i): i is Item => !!i);
  const earlier = unit.lessons
    .slice(0, idx)
    .flatMap((l) => l.newItems)
    .map((id) => byId.get(id))
    .filter((i): i is Item => !!i);
  const pool = uniqueById([...unit.items, ...(ctx.pool ?? [])]);

  const steps: Step[] = [];
  for (const gid of plan.grammar ?? []) {
    const g = unit.grammar.find((x) => x.id === gid);
    if (g) steps.push(tipStep(g, unit.lang));
  }
  for (const it of fresh) {
    steps.push(introStep(it, ctx.koPron));
    const r = recognitionStep(it, pool);
    if (r) steps.push(r);
  }
  const match = matchStep(shuffle([...fresh, ...sample(earlier, Math.max(0, 5 - fresh.length))]), `gen:match:${plan.id}`);
  if (match && fresh.length + earlier.length >= 3) steps.push(match);

  const authored = (plan.exercises ?? [])
    .map((id) => unit.exercises.find((e) => e.id === id))
    .filter((e): e is Exercise => !!e)
    .map((e) => fromExercise(e, unit.lang));
  const used = new Set(steps.map((s) => s.key));
  const prod = fresh.flatMap((it) => productionSteps(it, pool, ctx, 2)).filter((s) => !used.has(s.key));
  // one production step per item first, the second ones only if there is room
  const firstProd = fresh.map((it) => prod.find((s) => s.itemIds[0] === it.id)).filter((s): s is Step => !!s);
  const secondProd = prod.filter((s) => !firstProd.includes(s));
  const rev = sample(earlier, 2)
    .map((it) => reviewStep(it, pool, ctx))
    .filter((s): s is Step => !!s);
  const room = Math.max(0, LESSON_MAX_GRADED - countGraded(steps));
  let speakUsed = 0;
  const limited = [...authored, ...firstProd, ...rev, ...secondProd].filter((s) => {
    if (s.kind !== 'speak') return true;
    speakUsed += 1;
    return speakUsed <= 1;
  });
  const chosen = limited.slice(0, room);
  const authoredChosen = chosen.filter((s) => authored.includes(s));
  const genChosen = chosen.filter((s) => !authored.includes(s));
  steps.push(...interleave(authoredChosen, genChosen));

  return session('lesson', unit.lang, plan.title, steps, {
    unitId: unit.id,
    lessonId: plan.id,
    newItemIds: fresh.map((i) => i.id),
    xpBase: 10,
  });
}

export function buildStory(unit: UnitContent, plan: LessonPlan, ctx: BuildCtx): Session {
  const d = unit.dialogues.find((x) => x.id === plan.dialogue);
  if (!d) throw new Error(`dialogue not found: ${plan.dialogue}`);
  const steps: Step[] = [
    { kind: 'story', key: `story:${d.id}`, lang: unit.lang, itemIds: [], dialogue: d, showKoPron: ctx.koPron },
    ...d.questions.map((q) => fromExercise(q, unit.lang, { mode: 'story' })),
  ];
  // story lessons may also introduce a few items (e.g. a set phrase from the dialogue)
  const fresh = plan.newItems.map((id) => unit.items.find((i) => i.id === id)).filter((i): i is Item => !!i);
  for (const it of fresh) {
    steps.push(introStep(it, ctx.koPron));
    const r = recognitionStep(it, unit.items);
    if (r) steps.push(r);
  }
  return session('story', unit.lang, plan.title, steps, {
    unitId: unit.id,
    lessonId: plan.id,
    newItemIds: fresh.map((i) => i.id),
    xpBase: 12,
  });
}

/** End-of-unit review: authored exercises + generated steps over all unit items. */
export function buildUnitReview(unit: UnitContent, ctx: BuildCtx): Session {
  const pool = uniqueById([...unit.items, ...(ctx.pool ?? [])]);
  const authored = sample(unit.exercises, 8).map((e) => fromExercise(e, unit.lang));
  const gen = sample(unit.items, 9)
    .map((it) => reviewStep(it, pool, { ...ctx, speaking: false }, { st: 2, r: 5 } as CardState))
    .filter((s): s is Step => !!s);
  const speak = ctx.speaking
    ? sample(unit.items, 1)
        .map((it) => speakStep(it, ctx))
        .filter((s): s is SpeakStep => !!s)
    : [];
  const steps = shuffle([...authored, ...gen, ...speak]);
  return session('unitReview', unit.lang, `${unit.title} 복습`, steps, {
    unitId: unit.id,
    reviewItemIds: [],
    xpBase: 15,
  });
}

// ---------------------------------------------------------------- kana

/** The kana lesson's new characters in the parts it is played in (one part unless it is long — engine/kana.ts). */
export function kanaLessonParts(kana: KanaContent, lessonId: string): KanaChar[][] {
  const lesson = kana.lessons.find((l) => l.id === lessonId);
  if (!lesson) throw new Error(`kana lesson not found: ${lessonId}`);
  return splitKanaParts(kanaLessonChars(kana, lesson).chars);
}

/** The lesson's notes (KanaLesson.notes) as a tip card before the first character. */
function kanaNotesTip(lesson: KanaLesson): TipStep | null {
  const text = lesson.notes?.trim();
  if (!text) return null;
  return { ...tipStep({ id: `${lesson.id}-notes`, title: lesson.title, explanation: text, examples: [] }, 'ja'), label: '알아 두기' };
}

/**
 * Intro card item of a kana character. っ / ー make no sound alone, so their card carries a practice
 * word that uses them (played on demand) instead of the character's own audio.
 */
function kanaIntroItem(c: KanaChar, words: readonly Item[]): Item {
  const item = kanaItem(c);
  if (!silentKana(c.char)) return item;
  const w = words.find((x) => plain(x.text).includes(c.char));
  return w ? { ...item, examples: [{ text: w.text, translation: w.meaning, koPron: w.koPron }] } : item;
}

/** Practice words spelled only with these kana (small ゃ/ァ… count with the kana before them). */
function wordsWithin(words: readonly Item[], known: ReadonlySet<string>): Item[] {
  return words.filter((w) => morae(plain(w.text)).every((m) => known.has(m)));
}

/**
 * A kana lesson, or one part of a long one (`part`, 1-based — see kanaLessonParts): the lesson's notes,
 * then per new character an intro card and a reading question, the characters by ear (not っ/ー),
 * a match, practice words (in an early part only the words spelled with kana taught so far) and two
 * characters from before. The session title carries the part ("… (2/4)").
 */
export function buildKanaLesson(kana: KanaContent, lessonId: string, part = 1): Session {
  const lesson = kana.lessons.find((l) => l.id === lessonId);
  if (!lesson) throw new Error(`kana lesson not found: ${lessonId}`);
  const { chars: lessonChars, earlier: before } = kanaLessonChars(kana, lesson);
  const parts = splitKanaParts(lessonChars);
  const count = parts.length;
  const index = Math.min(count, Math.max(1, Math.floor(part) || 1));
  const chars = parts[index - 1];
  // earlier parts of this lesson count as taught before
  const earlier = [...before, ...parts.slice(0, index - 1).flat()];
  const known = [...earlier, ...chars];
  const pick = known.length >= 4 ? known : kana.chars;
  const allWords = kanaLessonWords(lesson);
  const steps: Step[] = [];
  const tip = kanaNotesTip(lesson);
  if (tip) steps.push(tip);
  for (const c of chars) {
    steps.push(introStep(kanaIntroItem(c, allWords), true));
    const r = kanaReadStep(c, pick);
    if (r) steps.push(r);
  }
  for (const c of shuffle(chars)) {
    const s = kanaListenStep(c, pick);
    if (s) steps.push(s);
  }
  const m = matchStep(shuffle(chars.map(kanaItem)), count > 1 ? `gen:match:${lesson.id}-p${index}` : `gen:match:${lesson.id}`);
  if (m) steps.push(m);
  // practice words built only from kana taught so far (the last part has them all)
  const at = kana.lessons.indexOf(lesson);
  const taught = new Set([...kana.lessons.slice(0, Math.max(0, at)).flatMap((l) => l.chars), ...known.map((c) => c.char)]);
  const words = index === count ? allWords : wordsWithin(allWords, taught);
  const picked = sample(words, 5);
  const knownChars = known.map((c) => c.char);
  for (const w of picked.slice(3)) {
    const t = kanaSpellStep(w, knownChars);
    if (t) steps.push(t);
  }
  for (const w of picked.slice(0, 3)) {
    // the choices are 한글 readings: every word of the lesson can be a distractor
    const r = kanaWordReadStep(w, allWords);
    if (r) steps.push(r);
  }
  const listenWord = sample(words, 1)[0];
  if (listenWord) {
    const l = kanaWordListenStep(listenWord, words);
    if (l) steps.push(l);
  }
  for (const c of sample(earlier, 2)) {
    const s = (Math.random() < 0.5 ? kanaListenStep(c, known) : null) ?? kanaReadStep(c, known);
    if (s) steps.push(s);
  }
  return session('kana', 'ja', kanaPartTitle(lesson.title, index, count), steps, {
    ...(count > 1 ? { id: `kana:${lesson.id}#${index}`, kanaPart: { index, count } } : {}),
    kanaLessonId: lesson.id,
    newItemIds: chars.map((c) => kanaItem(c).id),
    xpBase: 8,
  });
}

// ---------------------------------------------------------------- reviews & practice

export interface ReviewEntry {
  item: Item;
  card?: CardState;
  /** kana item → its character data, for kana-specific steps */
  kana?: KanaChar;
}

export function buildReview(entries: ReviewEntry[], ctx: BuildCtx, opts: { lang: Lang; title: string; allKana?: KanaChar[] }): Session {
  const pool = uniqueById([...entries.map((e) => e.item), ...(ctx.pool ?? [])]);
  const steps: Step[] = [];
  for (const e of entries) {
    let s: Step | null = null;
    // kana alternate reading and listening (っ / ー are always read: they make no sound alone)
    if (e.kana && opts.allKana) s = ((e.card?.r ?? 0) % 2 === 1 ? kanaListenStep(e.kana, opts.allKana) : null) ?? kanaReadStep(e.kana, opts.allKana);
    else s = reviewStep(e.item, pool, ctx, e.card);
    if (s) steps.push(s);
  }
  return session('review', opts.lang, opts.title, steps, {
    id: `review:${opts.lang}`,
    reviewItemIds: entries.map((e) => e.item.id),
    xpBase: 0,
  });
}

/** Up to n Part 5 exercises of a deck set: the ones testing these items first (Exercise.itemIds), then others. */
export function deckExercises(exercises: readonly Exercise[], itemIds: readonly string[], n: number): Exercise[] {
  const own = new Set(itemIds);
  const tests = (e: Exercise) => (e.itemIds ?? []).some((id) => own.has(id));
  return [...shuffle(exercises.filter(tests)), ...shuffle(exercises.filter((e) => !tests(e)))].slice(0, Math.max(0, n));
}

/** 말해보카-style vocabulary session: new words (intro → listen-meaning → production later) + due reviews. */
export function buildDeck(set: DeckSet, fresh: Item[], reviews: ReviewEntry[], ctx: BuildCtx, opts: { exercises?: number } = {}): Session {
  const pool = uniqueById([...set.items, ...(ctx.pool ?? [])]);
  const steps: Step[] = [];
  for (const it of fresh) {
    steps.push(introStep(it, false));
    const r = listenMeaningStep(it, pool) ?? meaningStep(it, pool);
    if (r) steps.push(r);
  }
  // 말해보카-style production: typed cloze first, multiple-choice cloze or reverse as fallback
  const later: Step[] = [];
  for (const it of fresh) {
    const gens: Gen[] = Math.random() < 0.65 ? [() => typeStep(it), () => fillStep(it, pool)] : [() => fillStep(it, pool), () => typeStep(it)];
    const s = pickSteps([...gens, () => reverseStep(it, pool)], 1)[0];
    if (s) later.push(s);
  }
  for (const e of reviews) {
    const s = reviewStep(e.item, pool, ctx, e.card);
    if (s) later.push(s);
  }
  const authored = deckExercises(set.exercises ?? [], [...fresh.map((i) => i.id), ...reviews.map((e) => e.item.id)], opts.exercises ?? 3).map((e) =>
    fromExercise(e, 'en'),
  );
  steps.push(...interleave(authored, later));
  return session('deck', 'en', set.title, steps, {
    deckSetId: set.id,
    newItemIds: fresh.map((i) => i.id),
    reviewItemIds: reviews.map((e) => e.item.id),
    xpBase: 0,
  });
}

/** Example sentence audio → Korean meaning (choices = other examples' translations). */
function listenSentenceStep(item: Item, ex: Example, pool: Item[]): ChoiceStep | null {
  // each translation shows its sentence once answered
  const others: Opt[] = [];
  const seen = new Set([normKey(ex.translation)]);
  for (const p of shuffle(pool)) {
    if (p.lang !== item.lang || p.id === item.id) continue;
    const e = p.examples[0];
    const t = e?.translation;
    if (!t || seen.has(normKey(t))) continue;
    seen.add(normKey(t));
    others.push({ value: t, ...(e.text?.trim() ? { note: e.text, noteLang: item.lang } : {}) });
    if (others.length >= 3) break;
  }
  if (!others.length) return null;
  const { choices, answer } = choiceSet({ value: ex.translation, note: ex.text, noteLang: item.lang }, others, 'ko');
  return {
    kind: 'choice',
    mode: 'listen',
    key: `gen:listen-sentence:${item.id}`,
    lang: item.lang,
    itemIds: [item.id],
    instruction: '듣고 알맞은 뜻을 고르세요',
    prompt: ex.text,
    promptLang: item.lang,
    hidePromptUntilAnswered: true,
    audio: [audioText(ex.text, item.lang)],
    transcript: [ex.text],
    choices,
    answer,
  };
}

export function buildListening(items: Item[], lang: Lang, ctx: BuildCtx): Session {
  const pool = uniqueById([...items, ...(ctx.pool ?? [])]);
  const steps: Step[] = [];
  for (const it of sample(items.filter((i) => i.examples.length), 10)) {
    const ex = shortestExample(it)!;
    const s = Math.random() < 0.5 ? buildStep(it, pool, true) : listenSentenceStep(it, ex, pool);
    const alt = s ?? listenSentenceStep(it, ex, pool) ?? listenStep(it, pool);
    if (alt) steps.push(alt);
  }
  return session('listening', lang, '듣기 연습', steps, { id: `listening:${lang}`, xpBase: 8 });
}

export function buildSpeaking(items: Item[], lang: Lang, ctx: BuildCtx): Session {
  const steps = sample(items, 8)
    .map((it) => speakStep(it, { ...ctx, speaking: true }))
    .filter((s): s is SpeakStep => !!s);
  return session('speaking', lang, '말하기 연습', steps, { id: `speaking:${lang}`, xpBase: 8 });
}

/** Where a mistake's exercise comes from, to ask it again (engine/prepare.ts resolves the entries). */
export interface MistakeSource {
  /** generated steps: the item they practised */
  item?: Item;
  /** a kana item: its character and the characters to draw distractors from */
  kana?: { char: KanaChar; all: KanaChar[] };
  /** an authored exercise, asked verbatim */
  exercise?: { ex: Exercise; lang: Lang };
  /** a step rebuilt from its own source: kana-lesson words, Claude practice items */
  step?: Step;
}

/** Most mistakes asked again in one session. */
export const MISTAKES_PER_SESSION = 12;

/** The step that asks a mistake again (null when it cannot be rebuilt, e.g. its content was removed). */
function mistakeStep(m: MistakeEntry, src: MistakeSource, pool: Item[], ctx: BuildCtx): Step | null {
  if (src.step) return src.step;
  if (src.exercise) return fromExercise(src.exercise.ex, src.exercise.lang);
  const it = src.item;
  if (!it) return null;
  const kana = src.kana;
  if (kana) return (m.key.startsWith('gen:kana-listen:') ? kanaListenStep(kana.char, kana.all) : null) ?? kanaReadStep(kana.char, kana.all);
  // the same exercise type as the missed one when the item still supports it
  let s: Step | null = null;
  switch (m.key.split(':')[1]) {
    case 'meaning':
      s = meaningStep(it, pool);
      break;
    case 'reverse':
      s = reverseStep(it, pool);
      break;
    case 'listen':
      s = listenStep(it, pool);
      break;
    case 'listen-meaning':
      s = listenMeaningStep(it, pool);
      break;
    case 'listen-sentence': {
      const ex = shortestExample(it);
      s = ex ? listenSentenceStep(it, ex, pool) : null;
      break;
    }
    case 'fill':
      s = fillStep(it, pool);
      break;
    case 'type':
      s = typeStep(it);
      break;
    case 'build':
      s = buildStep(it, pool);
      break;
    case 'dictation':
      s = buildStep(it, pool, true);
      break;
    case 'kanji-read':
      s = kanjiReadStep(it, pool);
      break;
    case 'pitfall':
      s = pitfallStep(it);
      break;
  }
  return s ?? reviewStep(it, pool, { ...ctx, speaking: false });
}

/**
 * Re-asks recent open mistakes, newest first, one step per exercise key: authored exercises verbatim,
 * kana-lesson words and Claude practice items rebuilt from their source, generated ones regenerated
 * for the item. A mistake that cannot be rebuilt any more is skipped without taking one of the slots.
 */
export function buildMistakes(entries: MistakeEntry[], resolve: (m: MistakeEntry) => MistakeSource, ctx: BuildCtx, lang?: Lang): Session {
  const latest = new Map<string, MistakeEntry>();
  for (const m of [...entries].reverse()) if (!m.cleared && (!lang || m.lang === lang) && !latest.has(m.key)) latest.set(m.key, m);
  const open = [...latest.values()].map((m) => ({ m, src: resolve(m) }));
  const pool = uniqueById([...open.flatMap(({ src }) => (src.item ? [src.item] : [])), ...(ctx.pool ?? [])]);
  const steps: Step[] = [];
  let first: MistakeEntry | undefined;
  for (const { m, src } of open) {
    if (steps.length >= MISTAKES_PER_SESSION) break;
    const s = mistakeStep(m, src, pool, ctx);
    if (!s) continue;
    steps.push({ ...s, key: m.key });
    first ??= m;
  }
  return session('mistakes', lang ?? first?.lang ?? 'en', '오답 복습', steps, {
    id: `mistakes:${lang ?? 'all'}`,
    reviewItemIds: [],
    xpBase: 0,
  });
}

/**
 * 약점 카드 re-teach: intro card (with the learner's own mnemonic) → recognition → production.
 * Kana are re-taught by their sound (read it, then pick it by ear): `allKana` supplies the distractors.
 */
export function buildReteach(entries: ReviewEntry[], ctx: BuildCtx, opts: { allKana?: KanaChar[] } = {}): Session {
  const pool = uniqueById([...entries.map((e) => e.item), ...(ctx.pool ?? [])]);
  const steps: Step[] = [];
  const later: Step[] = [];
  for (const e of entries) {
    if (e.kana && opts.allKana) {
      steps.push(introStep(e.item, true));
      const r = kanaReadStep(e.kana, opts.allKana);
      if (r) steps.push(r);
      const l = kanaListenStep(e.kana, opts.allKana);
      if (l) later.push(l);
      continue;
    }
    steps.push(introStep(e.item, ctx.koPron));
    const r = recognitionStep(e.item, pool);
    if (r) steps.push(r);
    later.push(...productionSteps(e.item, pool, { ...ctx, speaking: false }, 2));
  }
  steps.push(...shuffle(later));
  return session('reteach', entries[0]?.item.lang ?? 'en', '약점 카드 다시 배우기', steps, {
    id: 'reteach',
    reviewItemIds: entries.map((e) => e.item.id),
    xpBase: 0,
  });
}

/** Reconstructs the token order that spells `answer` (practice "order" items list tokens shuffled). */
export function orderTokens(tokens: string[], answer: string, lang: Lang): string[] | null {
  const target = normKey(answer);
  const used = new Array(tokens.length).fill(false);
  const out: string[] = [];
  const go = (sofar: string): boolean => {
    if (sofar === target) return out.length === tokens.length;
    for (let i = 0; i < tokens.length; i++) {
      if (used[i]) continue;
      const next = sofar + normKey(tokens[i]);
      if (!target.startsWith(next)) continue;
      used[i] = true;
      out.push(tokens[i]);
      if (go(next)) return true;
      used[i] = false;
      out.pop();
    }
    return false;
  };
  void lang;
  return go('') ? [...out] : null;
}

/** Step key of a Claude practice item: "practice:<unit id>:<item id>". */
export function practiceKey(unitId: string, itemId: string): string {
  return `practice:${unitId}:${itemId}`;
}

/** The unit and item of a practice step key (null for other keys). */
export function practiceKeyOf(key: string): { unitId: string; itemId: string } | null {
  const m = /^practice:([^:]+):(.+)$/.exec(key);
  return m ? { unitId: m[1], itemId: m[2] } : null;
}

/** One practice item pasted from Claude (langmaster.practice.v1) → step; null when its fields make none. JA cloze distractors come from the same pack. */
export function practiceStep(pack: PracticePack, it: PracticeItemV1): Step | null {
  const lang = pack.lang;
  const base = { key: practiceKey(pack.unitId, it.id), lang, itemIds: [] as string[], explanation: it.explain_ko };
  if (it.type === 'mcq' && it.choices && typeof it.answer === 'number') {
    const { choices, answer } = shuffled(it.choices, it.answer, it.choices_ko);
    const prompt = it.question ?? it.prompt_ko ?? '';
    return { kind: 'choice', ...base, mode: 'test', instruction: it.question ? (it.prompt_ko ?? '') : '', prompt, promptLang: detectLang(prompt), choices, answer };
  }
  if (it.type === 'cloze' && it.sentence && typeof it.answer === 'string') {
    if (lang === 'en')
      return {
        kind: 'type',
        ...base,
        instruction: it.prompt_ko || '빈칸에 알맞은 말을 입력하세요',
        prompt: it.prompt_ko ?? '',
        sentence: it.sentence,
        answers: [it.answer, ...(it.accept ?? [])],
        hint: hintFor(it.answer),
        answerAudio: audioText(it.sentence.replace('___', it.answer), 'en'),
      };
    const others = pack.items.filter((x) => x.type === 'cloze' && typeof x.answer === 'string' && x.answer !== it.answer).map((x) => x.answer as string);
    const opts = [...new Set(others)].slice(0, 3);
    if (!opts.length) return null;
    const { choices, answer } = choiceSet(it.answer, opts, 'ja');
    return { kind: 'choice', ...base, mode: 'fill', instruction: it.prompt_ko || '빈칸에 알맞은 말을 고르세요', sentence: it.sentence, choices, answer };
  }
  if (it.type === 'order' && it.tokens && typeof it.answer === 'string') {
    const ordered = orderTokens(it.tokens, it.answer, lang);
    if (!ordered) return null;
    return { kind: 'build', ...base, instruction: it.prompt_ko || '문장을 완성하세요', prompt: it.prompt_ko ?? '', promptLang: 'ko', bank: shuffle(it.tokens), answers: [ordered] };
  }
  if (it.type === 'translate' && it.source_ko && typeof it.answer === 'string') {
    if (lang === 'en')
      return { kind: 'type', ...base, instruction: '영어로 입력하세요', prompt: it.source_ko, answers: [it.answer, ...(it.accept ?? [])], answerAudio: audioText(it.answer, 'en') };
    return { kind: 'speak', ...base, mode: 'recall', instruction: '일본어로 말해 보세요', text: it.answer, translation: it.source_ko };
  }
  return null;
}

/** Practice items pasted from Claude (langmaster.practice.v1) → steps. */
export function practiceSteps(pack: PracticePack): Step[] {
  return pack.items.map((it) => practiceStep(pack, it)).filter((s): s is Step => !!s);
}

export function buildCheckpoint(test: CheckpointTest): Session {
  const steps: Step[] = test.sections.flatMap((sec) =>
    sec.questions.map((q) => fromExercise(q, 'ja', { section: sec.title, passage: sec.passage, instruction: sec.instructions })),
  );
  return session('checkpoint', 'ja', test.title, steps, {
    checkpointId: test.id,
    retryWrong: false,
    passScore: test.passScore,
    xpBase: 10,
  });
}

/** A step to re-ask after a wrong answer (choices/bank reshuffled). */
export function retryOf(step: Step): Step {
  if (step.kind === 'choice') {
    const order = shuffle(step.choices.map((_, i) => i));
    return { ...step, choices: order.map((i) => step.choices[i]), answer: order.indexOf(step.answer) };
  }
  if (step.kind === 'build') return { ...step, bank: shuffle(step.bank) };
  return step;
}

/** For display: the canonical answer text of a build step. */
export function buildAnswerText(step: BuildStep): string {
  return joinChunks(step.answers[0], step.lang);
}
