// Every line the app can say, read from the content files: what gets recorded (scripts/audio/lines.mjs) and packed
// for the app (scripts/audio/build-packs.mjs). A string that is missing here is spoken by the phone's mechanical
// voice, so audioLines.test.ts builds real sessions and screens and looks up everything they say.
// Node imports this file directly (type stripping): see the rules in spoken.ts.
import type { CheckpointTest, DeckSet, Dialogue, Example, Exercise, GlossEntry, GrammarPoint, Item, KanaContent, Lang, UnitContent } from '../types/content';
import type { PracticeItemV1 } from '../types/state';
import type { BundledPractice } from './content';
import { kanaReading } from './ruby.ts';
import { clipText, dialogueVoices, glossSpeech, lineKey, listenVoice, silentKana, SOUND_SAMPLES, spokenText, usualVoice, VOICE_SAMPLES, type VoiceId } from './spoken.ts';
import { detectLang, joinChunks, orderTokens } from './text.ts';

/** One content file; pass them in course order (the first file that says a line gets its clip). */
export type AudioFile =
  | { kind: 'kana'; data: KanaContent }
  | { kind: 'unit'; data: UnitContent }
  | { kind: 'deck'; data: DeckSet }
  | { kind: 'checkpoint'; data: CheckpointTest }
  | { kind: 'practice'; data: BundledPractice };

/** kana: one character of the chart; word: a word or phrase on its own; gloss: the word of a tap-to-gloss bubble. */
export type LineKind = 'kana' | 'word' | 'sentence' | 'dialogue' | 'gloss' | 'sample';

/** Where a dialogue line is said: helps the voice find the right tone. */
export interface LineScene {
  dialogue: string;
  title: string;
  /** Korean description of the situation */
  setting: string;
  speaker: string;
  /** what the other person has just said */
  prev?: string;
}

/** One recording to make. */
export interface AudioLine {
  /** the clip's id: lineKey(lang, text, voice) */
  key: string;
  lang: Lang;
  text: string;
  voice: VoiceId;
  /** the content file that says it first; its clips are downloaded together */
  pack: string;
  kind: LineKind;
  /** JA: how the whole text is read, in kana (absent when the content does not say) */
  reading?: string;
  /** Korean meaning or translation */
  ko?: string;
  scene?: LineScene;
  /** the app asks for this voice (dialogue lines, two-person listening, samples), so `key` is looked up as well */
  voiced?: true;
  /** other line keys that play this clip: the text without a voice, and the same sentence as word-bank tiles spell it */
  aliases?: string[];
}

interface Draft {
  lang: Lang;
  text: string;
  pack: string;
  kind: LineKind;
  /** set when it matters who says it */
  voice?: VoiceId;
  reading?: string;
  ko?: string;
  scene?: LineScene;
  /** the sentence as the word bank joins it, when that differs (no final "?") */
  tiles?: string;
}

type Extra = Partial<Pick<Draft, 'voice' | 'reading' | 'ko' | 'scene' | 'tiles'>>;
type Say = (raw: string | undefined, lang: Lang, kind: LineKind, extra?: Extra) => void;

/** Which description of a line wins when it is said in several places. */
const RANK: Record<LineKind, number> = { gloss: 0, word: 1, sentence: 2, sample: 3, kana: 4, dialogue: 5 };
const KANJI = /[\u3400-\u9fff々]/;

/** A word or phrase on its own, or a sentence. */
const shape = (text: string): LineKind => (/[.!?。！？…]$/.test(text.trim()) ? 'sentence' : 'word');

// ---------------------------------------------------------------- what each piece of content says

function sayExample(ex: Example, lang: Lang, say: Say) {
  const tiles = (ex.chunks?.length ?? 0) >= 2 ? joinChunks(ex.chunks!, lang) : undefined;
  say(ex.text, lang, 'sentence', { ko: ex.translation, tiles });
}

function sayItem(item: Item, say: Say) {
  say(item.ttsText ?? item.text, item.lang, shape(item.text), { ko: item.meaning, reading: item.reading });
  for (const ex of item.examples) sayExample(ex, item.lang, say);
  // the ✗/✓ question asks the first complete pair (pitfallStep)
  const pair = item.avoid?.find((a) => a.wrong && a.right);
  if (pair) say(pair.right, item.lang, 'sentence', { ko: pair.rightKo });
}

/** A choice is spoken when it is the right answer and not Korean, in its own language (answerSpeech). */
function sayAnswer(text: string | undefined, say: Say, ko?: string): boolean {
  const lang = text ? detectLang(text) : 'ko';
  if (lang === 'ko') return false;
  say(text, lang, shape(text!), { ko: ko || undefined });
  return true;
}

function sayExercise(ex: Exercise, lang: Lang, say: Say) {
  switch (ex.type) {
    case 'mcq': {
      say(ex.promptAudio, lang, 'sentence');
      const answered = sayAnswer(ex.choices[ex.answer], say, ex.choicesKo?.[ex.answer]);
      // Korean answer: ▶ in the feedback reads the question when that is not Korean
      if (!answered && !ex.promptAudio) sayAnswer(ex.prompt, say);
      return;
    }
    case 'fill':
      return say(ex.sentence.replace('___', ex.choices[ex.answer]), lang, 'sentence', { ko: ex.translation });
    case 'respond':
      say(ex.line, lang, 'sentence');
      sayAnswer(ex.choices[ex.answer], say, ex.choicesKo?.[ex.answer]);
      return;
    case 'fix':
      return say(ex.choices[ex.answer], lang, 'sentence', { ko: ex.choicesKo?.[ex.answer] || undefined });
    case 'order':
      return say(`${ex.before}${ex.pieces.join('')}${ex.after}`, lang, 'sentence', { ko: ex.translation });
    case 'listen':
      ex.audio.forEach((line, i) => say(line, lang, 'sentence', { voice: listenVoice(ex.voices?.[i]) }));
      sayAnswer(ex.choices[ex.answer], say, ex.choicesKo?.[ex.answer]);
      return;
    case 'build':
      return say(joinChunks(ex.answer, lang), lang, 'sentence', { ko: ex.prompt });
  }
}

function sayDialogue(d: Dialogue, lang: Lang, say: Say) {
  const voices = dialogueVoices(d);
  d.lines.forEach((l, i) => {
    const prev = d.lines[i - 1];
    say(l.text, lang, 'dialogue', {
      voice: voices[l.speaker],
      ko: l.translation,
      scene: {
        dialogue: d.id,
        title: d.title,
        setting: d.setting,
        speaker: d.speakers[l.speaker]?.name ?? l.speaker,
        ...(prev ? { prev: spokenText(prev.text, lang) } : {}),
      },
    });
  });
  for (const q of d.questions) sayExercise(q, lang, say);
}

function sayGlosses(glosses: Readonly<Record<string, readonly GlossEntry[]>> | undefined, say: Say) {
  for (const entries of Object.values(glosses ?? {})) for (const e of entries) say(glossSpeech(e), 'en', 'gloss', { ko: e.ko });
}

function sayGrammar(g: GrammarPoint, lang: Lang, say: Say) {
  for (const ex of g.examples) sayExample(ex, lang, say);
}

/** Practice packs added through Claude Code: the same rules as practiceStep (engine/build.ts). */
function sayPractice(it: PracticeItemV1, lang: Lang, say: Say) {
  if (it.type === 'mcq' && it.choices && typeof it.answer === 'number') {
    if (!sayAnswer(it.choices[it.answer], say, it.choices_ko?.[it.answer])) sayAnswer(it.question ?? it.prompt_ko, say);
    return;
  }
  if (typeof it.answer !== 'string') return;
  if (it.type === 'cloze' && it.sentence)
    // Japanese blanks are multiple choice: only the word is read out
    return lang === 'en' ? say(it.sentence.replace('___', it.answer), 'en', 'sentence') : say(it.answer, 'ja', shape(it.answer));
  if (it.type === 'order' && it.tokens) {
    const ordered = orderTokens(it.tokens, it.answer, lang);
    if (ordered) say(it.answer, lang, 'sentence', { ko: it.prompt_ko, tiles: joinChunks(ordered, lang) });
    return;
  }
  if (it.type === 'translate') say(it.answer, lang, 'sentence', { ko: it.source_ko });
}

/** The pack of a content file: named after it. */
function packOf(f: AudioFile): string {
  if (f.kind === 'kana') return 'ja-kana';
  return f.kind === 'practice' ? `${f.data.unit_id}-practice` : f.data.id;
}

function sayFile(f: AudioFile, say: Say) {
  switch (f.kind) {
    case 'kana':
      for (const c of f.data.chars) if (!silentKana(c.char)) say(c.char, 'ja', 'kana', { ko: `${c.koPron} (${c.romaji})` });
      for (const l of f.data.lessons) for (const w of l.words) say(w.text, 'ja', 'word', { ko: w.meaning });
      return;
    case 'unit': {
      const { lang } = f.data;
      for (const i of f.data.items) sayItem(i, say);
      for (const g of f.data.grammar) sayGrammar(g, lang, say);
      for (const x of f.data.exercises) sayExercise(x, lang, say);
      for (const d of f.data.dialogues) sayDialogue(d, lang, say);
      return sayGlosses(f.data.glosses, say);
    }
    case 'deck':
      for (const i of f.data.items) sayItem(i, say);
      for (const x of f.data.exercises ?? []) sayExercise(x, 'en', say);
      return sayGlosses(f.data.glosses, say);
    case 'checkpoint':
      for (const s of f.data.sections) for (const q of s.questions) sayExercise(q, 'ja', say);
      return;
    case 'practice':
      for (const it of f.data.items) sayPractice(it, f.data.lang, say);
  }
}

// ---------------------------------------------------------------- the list

/**
 * The recordings to make, in course order, one per text and voice. Every text gets a clip for the plain key; a text
 * that somebody says (a dialogue, a two-person listening question) uses that recording everywhere else too.
 * `warn` hears about content the renderer cannot get right: one spelling with two readings.
 */
export function linesOf(files: readonly AudioFile[], warn: (message: string) => void = () => {}): AudioLine[] {
  const drafts: Draft[] = [];
  const sayIn =
    (pack: string): Say =>
    (raw, lang, kind, extra = {}) => {
      const text = spokenText(raw ?? '', lang);
      if (!/[\p{L}\p{N}]/u.test(text) || detectLang(text) === 'ko') return; // nothing a voice of this language can read
      const { reading, ...rest } = extra;
      drafts.push({ lang, text, pack, kind, ...rest, reading: lang === 'ja' ? readingOf(raw!, reading) : undefined });
    };
  // the samples come first: 온보딩 plays one before anything else
  for (const lang of ['ja', 'en'] as const) {
    const say = sayIn(`${lang}-app`);
    say(SOUND_SAMPLES[lang], lang, 'sample');
    for (const voice of ['f1', 'm1'] as const) say(VOICE_SAMPLES[lang], lang, 'sample', { voice });
  }
  for (const f of files) sayFile(f, sayIn(packOf(f)));

  // the first person who says a text gives it its usual voice
  const usual = new Map<string, VoiceId>();
  for (const d of drafts) {
    const k = lineKey(d.lang, d.text);
    if (d.voice && !usual.has(k)) usual.set(k, d.voice);
  }

  const owner = new Map<string, string>();
  /** Two different texts on one key would play the wrong recording. */
  const claim = (key: string, what: string) => {
    if ((owner.get(key) ?? what) !== what) throw new Error(`two lines share the key ${key}: "${owner.get(key)}" and "${what}"`);
    owner.set(key, what);
    return key;
  };

  const lines = new Map<string, AudioLine & { aliases: string[] }>();
  /** plain key → the clip that plays it */
  const plainKeys = new Map<string, AudioLine & { aliases: string[] }>();
  for (const d of drafts) {
    const said = clipText(d.lang, d.text);
    const plainKey = claim(lineKey(d.lang, d.text), `${d.lang}||${said}`);
    const usualOne = usual.get(plainKey) ?? usualVoice(d.lang, d.text);
    const voice = d.voice ?? usualOne;
    const key = claim(lineKey(d.lang, d.text, voice), `${d.lang}|${voice}|${said}`);
    let line = lines.get(key);
    if (!line) {
      line = { key, lang: d.lang, text: d.text, voice, pack: d.pack, kind: d.kind, reading: d.reading, ko: d.ko, scene: d.scene, aliases: [] };
      lines.set(key, line);
    } else {
      if (RANK[d.kind] > RANK[line.kind]) Object.assign(line, { kind: d.kind, ko: d.ko ?? line.ko, scene: d.scene ?? line.scene });
      line.ko ??= d.ko;
      if (d.text.length > line.text.length) line.text = d.text; // the spelling with its full stop: the voice falls at the end
      if (d.reading && line.reading && soundOf(d.reading) !== soundOf(line.reading))
        warn(`${d.text}: ${line.reading} (${line.pack}) / ${d.reading} (${d.pack}) — one spelling, two readings: give one of them a ttsText`);
      line.reading ??= d.reading;
    }
    if (d.voice) line.voiced = true;
    if (voice === usualOne && !plainKeys.has(plainKey)) {
      plainKeys.set(plainKey, line);
      line.aliases.push(plainKey);
    }
  }
  // word-bank spellings, unless that text is a line of its own
  for (const d of drafts) {
    if (!d.tiles) continue;
    const k = claim(lineKey(d.lang, d.tiles), `${d.lang}||${clipText(d.lang, d.tiles)}`);
    const line = plainKeys.get(lineKey(d.lang, d.text));
    if (plainKeys.has(k) || !line) continue;
    plainKeys.set(k, line);
    line.aliases.push(k);
  }
  return [...lines.values()].map(tidy);
}

/** Kana reading of a Japanese text: its ruby, or `given` (Item.reading) for a kanji without any. */
function readingOf(raw: string, given?: string): string | undefined {
  const own = spokenText(kanaReading(raw), 'ja');
  if (!KANJI.test(own)) return own;
  const other = given ? spokenText(kanaReading(given), 'ja') : '';
  return other && !KANJI.test(other) ? other : undefined;
}

const soundOf = (reading: string) => clipText('ja', reading).replace(/[\s、。！？!?]/g, '');

/** Fixed field order, empty fields left out: the same content always gives the same file. */
function tidy(l: AudioLine): AudioLine {
  return {
    key: l.key,
    lang: l.lang,
    text: l.text,
    voice: l.voice,
    pack: l.pack,
    kind: l.kind,
    ...(l.reading ? { reading: l.reading } : {}),
    ...(l.ko ? { ko: l.ko } : {}),
    ...(l.scene ? { scene: l.scene } : {}),
    ...(l.voiced ? { voiced: true as const } : {}),
    ...(l.aliases?.length ? { aliases: l.aliases } : {}),
  };
}
