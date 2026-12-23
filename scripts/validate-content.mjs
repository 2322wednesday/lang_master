#!/usr/bin/env node
// Validates Lang Master content files under src/content/** against src/types/content.ts rules.
// Usage:
//   node scripts/validate-content.mjs                # everything
//   node scripts/validate-content.mjs <file.json>... # only these files (global id checks still load all)
// Exit code 1 when any ERROR is found. WARNs never fail.
import fs from 'node:fs';
import path from 'node:path';
// Node strips the types of this shared module (no runtime imports in it), so app and validator place glosses alike.
import { placeGlosses, tokenize } from '../src/lib/glossMatch.ts';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
// CONTENT_DIR lets generators validate a staging tree (e.g. .staging/content) without clashing with src/content ids.
const CONTENT = process.env.CONTENT_DIR ? path.resolve(process.env.CONTENT_DIR) : path.join(ROOT, 'src/content');

const errors = [];
const warnings = [];
const err = (f, m) => errors.push(`${rel(f)}: ${m}`);
const warn = (f, m) => warnings.push(`${rel(f)}: ${m}`);
const rel = (f) => path.relative(ROOT, f);

const RUBY = /\{([^{}|]+)\|([^{}|]+)\}/g;
const plain = (t) => t.replace(RUBY, '$1');
const kana = (t) => t.replace(RUBY, '$2');
const HIRA = /[\u3041-\u309f]/;
const KATA = /[\u30a1-\u30fa\u30fc]/;
const KANJI = /[\u4e00-\u9faf\u3400-\u4dbf々]/;
const KANA_ONLY = /^[\u3041-\u309f\u30a1-\u30fa\u30fc\u30fb、。！？!?・ー〜\s]+$/;
const HANGUL = /[\uac00-\ud7a3]/;
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const norm = (s) =>
  plain(String(s))
    .replace(/[\s　]+/g, '')
    .replace(/[.,!?;:"'“”‘’。、！？「」『』（）()…\-–—]/g, '')
    .toLowerCase();

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : d.name.endsWith('.json') && d.name !== 'manifest.json' ? [p] : [];
  });
}

function load(f) {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (e) {
    err(f, `invalid JSON: ${e.message}`);
    return null;
  }
}

/** Checks ruby markup: balanced braces, kanji/kana in base, kana-only reading. */
function checkRuby(f, ctx, text) {
  if (typeof text !== 'string') return;
  const stripped = text.replace(RUBY, '');
  if (/[{}|]/.test(stripped)) err(f, `${ctx}: malformed ruby markup in "${text}"`);
  for (const m of text.matchAll(RUBY)) {
    if (!KANJI.test(m[1])) warn(f, `${ctx}: ruby base "${m[1]}" has no kanji`);
    if (!KANA_ONLY.test(m[2])) err(f, `${ctx}: ruby reading "${m[2]}" must be kana only`);
  }
  // kanji outside ruby → warn (learner can't read it)
  if (KANJI.test(stripped)) warn(f, `${ctx}: kanji without reading in "${text}"`);
}

function checkExample(f, ctx, ex, lang, unit) {
  if (!ex || typeof ex !== 'object') return err(f, `${ctx}: example must be an object`);
  if (!isStr(ex.text)) err(f, `${ctx}: example.text required`);
  if (!isStr(ex.translation)) err(f, `${ctx}: example.translation required`);
  if (lang === 'ja') {
    checkRuby(f, ctx, ex.text);
    if (unit?.showKoPron && !isStr(ex.koPron)) warn(f, `${ctx}: koPron missing in a showKoPron unit`);
  }
  if (ex.chunks !== undefined) {
    if (!Array.isArray(ex.chunks) || ex.chunks.length < 2 || !ex.chunks.every(isStr))
      err(f, `${ctx}: chunks must be >=2 non-empty strings`);
    else {
      const joined = lang === 'ja' ? ex.chunks.join('') : ex.chunks.join(' ');
      if (norm(joined) !== norm(ex.text)) err(f, `${ctx}: chunks do not rebuild the sentence ("${plain(joined)}" vs "${plain(ex.text)}")`);
      if (lang === 'ja') ex.chunks.forEach((c) => checkRuby(f, `${ctx}.chunk`, c));
    }
  }
}

function checkChoices(f, ctx, ex) {
  if (!Array.isArray(ex.choices) || ex.choices.length < 2 || ex.choices.length > 6 || !ex.choices.every(isStr))
    return err(f, `${ctx}: choices must be 2-6 non-empty strings`);
  if (!Number.isInteger(ex.answer) || ex.answer < 0 || ex.answer >= ex.choices.length) err(f, `${ctx}: answer index out of range`);
  const n = ex.choices.map(norm);
  if (new Set(n).size !== n.length) err(f, `${ctx}: duplicate choices`);
}

// ---------------------------------------------------------------- EN choice meanings + tap-to-gloss
const LATIN = /[A-Za-z]/;
/** English text: Latin letters and no Hangul. */
const isEnText = (t) => typeof t === 'string' && LATIN.test(t) && !HANGUL.test(t);
/** "말도 안 돼!, 설마!": alternatives in a Korean meaning are separated with " / " (as in item meanings) */
const BANG_COMMA = /[!?],\s/;
const koSeparator = (f, ctx, k) => {
  if (typeof k === 'string' && BANG_COMMA.test(k)) warn(f, `${ctx} "${k}": separate alternatives with " / ", not "!," or "?,"`);
};

/** EN: every English choice needs its Korean meaning (choicesKo, same order), shown after answering. */
function checkChoicesKo(f, ctx, ex) {
  if (!Array.isArray(ex.choices)) return;
  const needs = ex.choices.map(isEnText);
  if (ex.choicesKo === undefined) {
    if (needs.some(Boolean)) err(f, `${ctx}: English choices need choicesKo (Korean meaning of each choice)`);
    return;
  }
  if (!Array.isArray(ex.choicesKo) || ex.choicesKo.length !== ex.choices.length)
    return err(f, `${ctx}: choicesKo must have one entry per choice (${ex.choices.length})`);
  ex.choicesKo.forEach((k, i) => {
    if (typeof k !== 'string') return err(f, `${ctx}: choicesKo[${i}] must be a string`);
    if (needs[i] && (!isStr(k) || !HANGUL.test(k))) err(f, `${ctx}: choicesKo[${i}] must be Korean (meaning of "${ex.choices[i]}")`);
    if (needs[i] && isStr(k) && norm(k) === norm(ex.choices[i])) err(f, `${ctx}: choicesKo[${i}] repeats the choice`);
    if (k.length > 60) warn(f, `${ctx}: choicesKo[${i}] is long (${k.length} chars) — keep it to a short line`);
    koSeparator(f, `${ctx}: choicesKo[${i}]`, k);
  });
  if (!needs.some(Boolean)) warn(f, `${ctx}: choicesKo given but every choice is already Korean`);
}

/** English sentences of an EN unit or deck set that must carry tap-to-gloss entries: text → where it is used. */
function enSentences(c) {
  const out = new Map();
  const add = (t, where) => {
    if (isStr(t) && !out.has(t)) out.set(t, where);
  };
  const fromExercise = (x, where) => {
    if (!x || typeof x !== 'object') return;
    if (x.type === 'fill') add(x.sentence, `${where} sentence`);
    if (x.type === 'respond') add(x.line, `${where} line`);
    if (x.type === 'fix' && isEnText(x.wrong)) add(x.wrong, `${where} wrong`);
    if (x.type === 'listen') (x.audio ?? []).forEach((a) => add(a, `${where} audio`));
    if (x.type === 'mcq' && isStr(x.promptAudio)) add(x.promptAudio, `${where} promptAudio`);
    // an English prompt or question is shown as target text, glossed once answered (Korean ones are not)
    if ((x.type === 'mcq' || x.type === 'fix') && isEnText(x.prompt)) add(x.prompt, `${where} prompt`);
    if (x.type === 'listen' && isEnText(x.question)) add(x.question, `${where} question`);
  };
  for (const it of c.items ?? []) for (const ex of it?.examples ?? []) add(ex?.text, `${it.id} example`);
  for (const g of c.grammar ?? []) for (const ex of g?.examples ?? []) add(ex?.text, `${g.id} example`);
  for (const d of c.dialogues ?? []) {
    for (const l of d?.lines ?? []) add(l?.text, `${d.id} line`);
    for (const q of d?.questions ?? []) fromExercise(q, q?.id);
  }
  // a malformed (null) exercise is reported by checkExercise; it must not stop the run here
  for (const x of c.exercises ?? []) fromExercise(x, x?.id);
  return out;
}

// Words a gloss may leave out (the coverage warning skips them): articles, pronouns, auxiliaries,
// basic prepositions and conjunctions. Names (capitalized inside a sentence) and numbers are skipped too.
const GLOSS_STOP = new Set(
  `a an the this that these those some any each every no another other such
  i me my mine myself you your yours yourself yourselves he him his himself she her hers herself it its itself
  we us our ours ourselves they them their theirs themselves one ones who whom whose which what
  be am is are was were been being do does did done doing have has had having
  will would shall should can could may might must
  i'm you're he's she's it's we're they're i've you've we've they've i'd you'd he'd she'd we'd they'd
  i'll you'll he'll she'll we'll they'll it'll that's there's here's what's who's let's
  don't doesn't didn't isn't aren't wasn't weren't haven't hasn't hadn't won't wouldn't can't couldn't shouldn't
  to of in on at for with by from as into onto via per and or but so if because than then when while where
  though although whether nor not too very there here how why oh ok okay yes yeah uh um ah s`.split(/\s+/),
);

const TITLES = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'jr', 'sr']);
function uncoveredWords(sentence, words) {
  const out = [];
  let start = true; // at the start of a sentence (capitalized words there are not names)
  let prev = '';
  let wi = 0;
  for (const t of tokenize(sentence)) {
    if (!t.word) {
      // "Ms. Alvarez": the period of a title does not start a new sentence
      if (/[.!?:"“]/.test(t.text) && !(TITLES.has(prev) && /^\.\s*$/.test(t.text))) start = true;
      continue;
    }
    const w = words[wi++];
    const lower = t.text.replace(/’/g, "'").toLowerCase();
    prev = lower;
    const name = !start && /^\p{Lu}/u.test(t.text);
    start = false;
    if (w.entry !== -1 || name || /^\d/.test(t.text) || GLOSS_STOP.has(lower) || TITLES.has(lower)) continue;
    out.push(t.text);
  }
  return out;
}

const short = (t) => (t.length > 60 ? `${t.slice(0, 57)}…` : t);

/** EN unit/deck: `glosses` covers every English sentence, and every entry fits its sentence. */
function checkGlosses(f, ctx, c) {
  const sentences = enSentences(c);
  const g = c.glosses;
  if (g !== undefined && (typeof g !== 'object' || g === null || Array.isArray(g))) return err(f, `${ctx}: glosses must be an object`);
  const map = g ?? {};
  let missingCount = 0;
  for (const [text, where] of sentences) {
    if (!Object.prototype.hasOwnProperty.call(map, text)) {
      missingCount++;
      if (missingCount <= 5) err(f, `${ctx}: no glosses for ${where}: "${short(text)}"`);
    }
  }
  if (missingCount > 5) err(f, `${ctx}: …and ${missingCount - 5} more sentences without glosses (${missingCount}/${sentences.size} missing)`);
  for (const [text, entries] of Object.entries(map)) {
    const kctx = `${ctx}.glosses["${short(text)}"]`;
    if (!sentences.has(text)) err(f, `${kctx}: not a sentence of this file (examples, dialogue lines, exercise sentences) — remove it or fix the key`);
    if (!Array.isArray(entries)) {
      err(f, `${kctx}: must be an array of {text, ko, base?}`);
      continue;
    }
    if (!entries.length) warn(f, `${kctx}: no entries`);
    entries.forEach((e, i) => {
      if (!e || typeof e !== 'object') return err(f, `${kctx}[${i}]: must be an object {text, ko, base?}`);
      for (const k of Object.keys(e)) if (!['text', 'ko', 'base'].includes(k)) err(f, `${kctx}[${i}]: unknown field "${k}"`);
      if (!isStr(e.text)) err(f, `${kctx}[${i}]: text required`);
      if (!isStr(e.ko) || !HANGUL.test(e.ko)) err(f, `${kctx}[${i}] "${e.text}": ko must be Korean`);
      else if (e.ko.length > 30) warn(f, `${kctx}[${i}] "${e.text}": ko is long (${e.ko.length} chars)`);
      koSeparator(f, `${kctx}[${i}] "${e.text}": ko`, e.ko);
      if (e.base !== undefined) {
        if (!isStr(e.base) || HANGUL.test(e.base) || !LATIN.test(e.base)) err(f, `${kctx}[${i}] "${e.text}": base must be English`);
        else if (e.base.trim().toLowerCase() === String(e.text).trim().toLowerCase()) warn(f, `${kctx}[${i}] "${e.text}": base equals text — leave it out`);
      }
    });
    const p = placeGlosses(text, entries);
    for (const i of p.missing)
      err(f, `${kctx}[${i}] "${entries[i]?.text}": does not fit the sentence (words must appear in it, entries in sentence order, no word in two entries)`);
    for (const i of p.needlessGap) warn(f, `${kctx}[${i}] "${entries[i]?.text}": its parts are adjacent — drop the " … "`);
    const left = uncoveredWords(text, p.words);
    if (left.length) warn(f, `${kctx}: words without a gloss: ${left.join(', ')}`);
  }
}

const EX_TYPES = new Set(['mcq', 'fill', 'respond', 'build', 'fix', 'order', 'listen']);
function checkExercise(f, ctx, ex, lang, itemIds) {
  if (!ex || typeof ex !== 'object') return err(f, `${ctx}: exercise must be an object`);
  if (!isStr(ex.id)) err(f, `${ctx}: exercise id required`);
  if (!EX_TYPES.has(ex.type)) return err(f, `${ctx}: unknown exercise type "${ex.type}"`);
  for (const id of ex.itemIds ?? []) if (itemIds && !itemIds.has(id)) err(f, `${ctx}: itemIds references unknown item "${id}"`);
  const ja = lang === 'ja';
  // optional Korean instruction line above the prompt (overrides the type's default)
  if (ex.instruction !== undefined) {
    if (!isStr(ex.instruction)) err(f, `${ctx}: instruction must be a non-empty string`);
    else {
      if (!HANGUL.test(ex.instruction)) warn(f, `${ctx}: instruction should be Korean ("${ex.instruction}")`);
      if (/\n/.test(ex.instruction)) err(f, `${ctx}: instruction must be one line`);
      if ((ex.instruction.match(/\*\*/g) ?? []).length % 2) err(f, `${ctx}: unbalanced ** in instruction`);
      if (ja) checkRuby(f, `${ctx}.instruction`, ex.instruction);
    }
  }
  switch (ex.type) {
    case 'mcq':
      if (!isStr(ex.prompt)) err(f, `${ctx}: prompt required`);
      checkChoices(f, ctx, ex);
      if (ja) ex.choices?.forEach((c) => checkRuby(f, `${ctx}.choice`, c));
      break;
    case 'fill':
      if (!isStr(ex.sentence) || !ex.sentence.includes('___')) err(f, `${ctx}: sentence must contain "___"`);
      checkChoices(f, ctx, ex);
      if (ja) checkRuby(f, ctx, ex.sentence);
      break;
    case 'respond':
      if (!isStr(ex.situation) || !isStr(ex.line)) err(f, `${ctx}: situation and line required`);
      checkChoices(f, ctx, ex);
      if (ja) checkRuby(f, ctx, ex.line);
      break;
    case 'fix':
      if (!isStr(ex.prompt)) err(f, `${ctx}: prompt required`);
      checkChoices(f, ctx, ex);
      break;
    case 'listen':
      if (!Array.isArray(ex.audio) || !ex.audio.length || !ex.audio.every(isStr)) err(f, `${ctx}: audio must be non-empty string[]`);
      // who says each line: without it two people talking could end up in one voice, or one person in two
      if (ex.voices !== undefined) {
        if (!Array.isArray(ex.voices) || ex.voices.length !== ex.audio?.length || !ex.voices.every((v) => v === 'f' || v === 'm'))
          err(f, `${ctx}: voices must have "f" or "m" for each audio line`);
      } else if (ex.audio?.length > 1) warn(f, `${ctx}: ${ex.audio.length} audio lines without voices ("f" / "m" per line)`);
      if (!isStr(ex.question)) err(f, `${ctx}: question required`);
      checkChoices(f, ctx, ex);
      break;
    case 'build': {
      if (!isStr(ex.prompt)) err(f, `${ctx}: prompt required`);
      if (!Array.isArray(ex.answer) || ex.answer.length < 2 || !ex.answer.every(isStr)) err(f, `${ctx}: answer must be >=2 chunks`);
      if (!Array.isArray(ex.distractors) || !ex.distractors.every(isStr)) err(f, `${ctx}: distractors must be string[]`);
      else {
        const a = new Set((ex.answer ?? []).map(norm));
        for (const d of ex.distractors) if (a.has(norm(d))) err(f, `${ctx}: distractor "${d}" equals an answer chunk`);
      }
      if (ja) [...(ex.answer ?? []), ...(ex.distractors ?? [])].forEach((c) => checkRuby(f, `${ctx}.chunk`, c));
      break;
    }
    case 'order':
      if (!isStr(ex.before) && !isStr(ex.after)) err(f, `${ctx}: before/after required`);
      if (!Array.isArray(ex.pieces) || ex.pieces.length !== 4 || !ex.pieces.every(isStr)) err(f, `${ctx}: pieces must be 4 strings`);
      else if (new Set(ex.pieces.map(norm)).size !== 4) err(f, `${ctx}: pieces must be distinct`);
      if (!Number.isInteger(ex.star) || ex.star < 0 || ex.star > 3) err(f, `${ctx}: star must be 0-3`);
      break;
  }
  if (ex.choicesKo !== undefined && !['mcq', 'fill', 'respond', 'fix', 'listen'].includes(ex.type)) err(f, `${ctx}: choicesKo only goes with choice exercises`);
  if (lang === 'en') checkChoicesKo(f, ctx, ex);
  else if (ex.choicesKo !== undefined) warn(f, `${ctx}: choicesKo is only used for English exercises`);
}

const allIds = new Map(); // id -> file
function claimId(f, id, what) {
  if (!isStr(id)) return err(f, `${what}: missing id`);
  if (allIds.has(id) && allIds.get(id) !== f) err(f, `${what} id "${id}" also used in ${rel(allIds.get(id))}`);
  else if (allIds.has(id)) err(f, `${what} id "${id}" duplicated in this file`);
  allIds.set(id, f);
}

const KINDS = new Set(['kana', 'word', 'expression', 'kanji']);
function checkItem(f, ctx, it, lang, unit, prefix) {
  if (!it || typeof it !== 'object') return err(f, `${ctx}: item must be an object`);
  claimId(f, it.id, ctx);
  if (prefix && isStr(it.id) && !it.id.startsWith(prefix)) err(f, `${ctx}: id "${it.id}" must start with "${prefix}"`);
  if (it.lang !== lang) err(f, `${ctx}: lang must be "${lang}"`);
  if (!KINDS.has(it.kind)) err(f, `${ctx}: kind must be kana|word|expression|kanji`);
  if (!isStr(it.text)) err(f, `${ctx}: text required`);
  if (!isStr(it.meaning)) err(f, `${ctx}: meaning required`);
  if (!Array.isArray(it.examples)) err(f, `${ctx}: examples must be an array`);
  else {
    if (it.kind !== 'kana' && it.examples.length === 0) warn(f, `${ctx}: no examples`);
    it.examples.forEach((ex, i) => checkExample(f, `${ctx}.examples[${i}]`, ex, lang, unit));
  }
  if (lang === 'ja') {
    // a kanji item's text is the bare character (its readings are in on/kun), so only check markup there
    if (it.kind !== 'kanji') checkRuby(f, ctx, it.text);
    if (it.kind !== 'kanji') {
      if (!isStr(it.reading)) err(f, `${ctx}: JA item needs reading`);
      else {
        if (!KANA_ONLY.test(it.reading)) err(f, `${ctx}: reading "${it.reading}" must be kana only`);
        if (norm(kana(it.text)) !== norm(it.reading)) err(f, `${ctx}: reading "${it.reading}" != ruby reading "${kana(it.text)}"`);
      }
      if (unit?.showKoPron && !isStr(it.koPron)) warn(f, `${ctx}: koPron missing in a showKoPron unit`);
    } else {
      if ([...plain(it.text)].length !== 1) err(f, `${ctx}: kanji item text must be one character`);
      if (!isStr(it.hanja)) warn(f, `${ctx}: kanji item should have hanja (한자음)`);
      if (!Array.isArray(it.on) || !Array.isArray(it.kun)) err(f, `${ctx}: kanji item needs on[] and kun[]`);
    }
  } else {
    if (KANJI.test(it.text) || HIRA.test(it.text)) err(f, `${ctx}: EN item contains CJK text`);
    if (it.register && !['casual', 'neutral', 'formal'].includes(it.register)) err(f, `${ctx}: bad register`);
    if (it.avoid !== undefined && !Array.isArray(it.avoid)) err(f, `${ctx}: avoid must be an array`);
    for (const [i, a] of (Array.isArray(it.avoid) ? it.avoid : []).entries()) {
      if (!a || typeof a !== 'object') {
        err(f, `${ctx}: avoid entries need wrong + right + why`);
        continue;
      }
      if (!isStr(a.wrong) || !isStr(a.right) || !isStr(a.why)) err(f, `${ctx}: avoid entries need wrong + right + why`);
      else if (a.wrong.trim() === a.right.trim()) err(f, `${ctx}: avoid entry wrong === right`);
      // the Korean lines under the two sentences of the generated ✗/✓ question (shown after answering): every pair has both
      for (const k of ['rightKo', 'wrongKo']) {
        if (a[k] == null || (typeof a[k] === 'string' && !a[k].trim()))
          err(f, `${ctx}: avoid[${i}] needs ${k} (the Korean line under its ${k === 'rightKo' ? 'natural' : 'wrong'} sentence)`);
        else if (!isStr(a[k]) || !HANGUL.test(a[k])) err(f, `${ctx}: avoid ${k} must be Korean`);
        else {
          if (a[k].length > 60) warn(f, `${ctx}: avoid ${k} is long (${a[k].length} chars) — keep it to a short line`);
          koSeparator(f, `${ctx}: avoid ${k}`, a[k]);
        }
      }
    }
    if (it.situation !== undefined && !isStr(it.situation)) err(f, `${ctx}: situation must be a non-empty string`);
  }
}

function checkDialogue(f, ctx, d, lang, itemIds, unit) {
  claimId(f, d.id, ctx);
  if (!isStr(d.title) || !isStr(d.setting)) err(f, `${ctx}: title and setting required`);
  const sp = d.speakers && typeof d.speakers === 'object' ? d.speakers : null;
  if (!sp || Object.keys(sp).length < 2) err(f, `${ctx}: needs >=2 speakers`);
  if (!Array.isArray(d.lines) || d.lines.length < 4) err(f, `${ctx}: needs >=4 lines`);
  for (const [i, l] of (d.lines ?? []).entries()) {
    if (!sp?.[l.speaker]) err(f, `${ctx}.lines[${i}]: unknown speaker "${l.speaker}"`);
    if (!isStr(l.text) || !isStr(l.translation)) err(f, `${ctx}.lines[${i}]: text and translation required`);
    if (lang === 'ja') {
      checkRuby(f, `${ctx}.lines[${i}]`, l.text);
      if (unit?.showKoPron && !isStr(l.koPron)) warn(f, `${ctx}.lines[${i}]: koPron missing in a showKoPron unit`);
    }
  }
  if (!Array.isArray(d.questions) || d.questions.length < 2) warn(f, `${ctx}: fewer than 2 comprehension questions`);
  for (const [i, q] of (d.questions ?? []).entries()) {
    claimId(f, q?.id, `${ctx}.questions[${i}]`);
    checkExercise(f, `${ctx}.questions[${i}]`, q, lang, itemIds);
  }
}

function checkUnit(f, u) {
  const ctx = `unit ${u.id}`;
  for (const k of ['id', 'lang', 'title', 'canDo', 'items', 'grammar', 'lessons', 'dialogues', 'exercises'])
    if (!(k in u)) err(f, `${ctx}: missing "${k}"`);
  if (path.basename(f, '.json') !== u.id) err(f, `file name must equal unit id`);
  const lang = u.lang;
  if (!['en', 'ja'].includes(lang)) return err(f, `${ctx}: lang must be en|ja`);
  claimId(f, u.id, ctx);
  const itemIds = new Set();
  for (const [i, it] of (u.items ?? []).entries()) {
    checkItem(f, `${ctx}.items[${i}]`, it, lang, u, `${u.id}-`);
    if (isStr(it?.id)) itemIds.add(it.id);
  }
  const grammarIds = new Set();
  for (const [i, g] of (u.grammar ?? []).entries()) {
    claimId(f, g.id, `${ctx}.grammar[${i}]`);
    grammarIds.add(g.id);
    if (!isStr(g.title) || !isStr(g.explanation)) err(f, `${ctx}.grammar[${i}]: title and explanation required`);
    for (const [j, ex] of (g.examples ?? []).entries()) checkExample(f, `${ctx}.grammar[${i}].examples[${j}]`, ex, lang, u);
  }
  const exIds = new Set();
  for (const [i, ex] of (u.exercises ?? []).entries()) {
    claimId(f, ex?.id, `${ctx}.exercises[${i}]`);
    if (isStr(ex?.id)) exIds.add(ex.id);
    checkExercise(f, `${ctx}.exercises[${i}]`, ex, lang, itemIds);
  }
  const dlgIds = new Set();
  for (const [i, d] of (u.dialogues ?? []).entries()) {
    checkDialogue(f, `${ctx}.dialogues[${i}]`, d, lang, itemIds, u);
    if (isStr(d?.id)) dlgIds.add(d.id);
  }
  const introduced = new Map();
  const usedEx = new Set();
  for (const [i, l] of (u.lessons ?? []).entries()) {
    const lctx = `${ctx}.lessons[${i}]`;
    claimId(f, l.id, lctx);
    if (isStr(l.id) && !l.id.startsWith(`${u.id}-l`)) err(f, `${lctx}: id must look like ${u.id}-l1`);
    if (!isStr(l.title)) err(f, `${lctx}: title required`);
    for (const id of l.newItems ?? []) {
      if (!itemIds.has(id)) err(f, `${lctx}: newItems references unknown "${id}"`);
      if (introduced.has(id)) err(f, `${lctx}: item "${id}" already introduced in ${introduced.get(id)}`);
      introduced.set(id, l.id);
    }
    for (const id of l.grammar ?? []) if (!grammarIds.has(id)) err(f, `${lctx}: unknown grammar "${id}"`);
    for (const id of l.exercises ?? []) {
      if (!exIds.has(id)) err(f, `${lctx}: unknown exercise "${id}"`);
      usedEx.add(id);
    }
    if (l.dialogue && !dlgIds.has(l.dialogue)) err(f, `${lctx}: unknown dialogue "${l.dialogue}"`);
    if (!l.dialogue && !(l.newItems ?? []).length) warn(f, `${lctx}: lesson introduces nothing`);
  }
  for (const id of itemIds) if (!introduced.has(id)) err(f, `${ctx}: item "${id}" is never introduced in a lesson`);
  for (const id of exIds) if (!usedEx.has(id)) warn(f, `${ctx}: exercise "${id}" is not used by any lesson`);
  if ((u.lessons ?? []).length < 3) warn(f, `${ctx}: only ${(u.lessons ?? []).length} lessons`);
  if (lang === 'en') checkGlosses(f, ctx, u);
  else if (u.glosses !== undefined) warn(f, `${ctx}: glosses are only used in English files`);
  if (!u.roleplay) warn(f, `${ctx}: no roleplay`);
  else if (!isStr(u.roleplay.title) || !isStr(u.roleplay.scenario) || !Array.isArray(u.roleplay.goals))
    err(f, `${ctx}: roleplay needs title, scenario, goals`);
}

function checkDeck(f, d) {
  const ctx = `deck ${d.id}`;
  if (path.basename(f, '.json') !== d.id) err(f, `file name must equal deck id`);
  claimId(f, d.id, ctx);
  if (!isStr(d.title)) err(f, `${ctx}: title required`);
  for (const [i, it] of (d.items ?? []).entries()) checkItem(f, `${ctx}.items[${i}]`, it, 'en', null, `${d.id}-`);
  if ((d.items ?? []).length < 10) warn(f, `${ctx}: only ${(d.items ?? []).length} items`);
  const itemIds = new Set((d.items ?? []).map((it) => it?.id).filter(isStr));
  for (const [i, ex] of (d.exercises ?? []).entries()) {
    claimId(f, ex?.id, `${ctx}.exercises[${i}]`);
    if (isStr(ex?.id) && !ex.id.startsWith(`${d.id}-`)) err(f, `${ctx}.exercises[${i}]: id must start with "${d.id}-"`);
    checkExercise(f, `${ctx}.exercises[${i}]`, ex, 'en', itemIds);
  }
  checkGlosses(f, ctx, d);
}

function checkKana(f, k) {
  const chars = new Map();
  for (const [i, c] of (k.chars ?? []).entries()) {
    const ctx = `chars[${i}]`;
    if (!isStr(c.char) || !isStr(c.romaji) || !isStr(c.koPron) || !isStr(c.row)) err(f, `${ctx}: char, romaji, koPron, row required`);
    if (!['hiragana', 'katakana'].includes(c.script)) err(f, `${ctx}: bad script`);
    if (chars.has(c.char)) err(f, `${ctx}: duplicate char ${c.char}`);
    chars.set(c.char, c);
  }
  const taught = new Set();
  const ids = new Set();
  for (const [i, l] of (k.lessons ?? []).entries()) {
    const ctx = `lessons[${i}](${l.id})`;
    if (ids.has(l.id)) err(f, `${ctx}: duplicate id`);
    ids.add(l.id);
    // shown as a tip card at the start of the lesson (RichText: **bold**, ruby)
    if (l.notes !== undefined) {
      if (!isStr(l.notes)) err(f, `${ctx}: notes must be a non-empty string`);
      else {
        checkRuby(f, `${ctx}.notes`, l.notes);
        if ((l.notes.match(/\*\*/g) ?? []).length % 2) err(f, `${ctx}: unbalanced ** in notes`);
      }
    }
    for (const c of l.chars ?? []) {
      if (!chars.has(c)) err(f, `${ctx}: char "${c}" missing from chars[]`);
      for (const ch of c) taught.add(ch);
    }
    if (l.script === 'katakana') taught.add('ー');
    for (const w of l.words ?? []) {
      if (!isStr(w.text) || !isStr(w.meaning) || !isStr(w.koPron)) err(f, `${ctx}: word needs text, meaning, koPron`);
      for (const ch of w.text ?? '')
        if ((HIRA.test(ch) || KATA.test(ch)) && !taught.has(ch)) err(f, `${ctx}: word "${w.text}" uses untaught "${ch}"`);
    }
  }
}

function checkCheckpoint(f, t, unitIds) {
  const ctx = `checkpoint ${t.id}`;
  if (path.basename(f, '.json') !== t.id) err(f, `file name must equal checkpoint id`);
  claimId(f, t.id, ctx);
  if (!unitIds.has(t.afterUnit)) warn(f, `${ctx}: afterUnit "${t.afterUnit}" not found among units`);
  if (!Number.isFinite(t.passScore)) err(f, `${ctx}: passScore required`);
  let n = 0;
  for (const [i, s] of (t.sections ?? []).entries()) {
    if (!['vocab', 'grammar', 'reading', 'listening'].includes(s.kind)) err(f, `${ctx}.sections[${i}]: bad kind`);
    if (s.passage) checkRuby(f, `${ctx}.sections[${i}].passage`, s.passage);
    for (const [j, q] of (s.questions ?? []).entries()) {
      claimId(f, q?.id, `${ctx}.sections[${i}].questions[${j}]`);
      checkExercise(f, `${ctx}.sections[${i}].questions[${j}]`, q, 'ja', null);
      n++;
    }
  }
  if (n < 10) warn(f, `${ctx}: only ${n} questions`);
}

// ---------------------------------------------------------------- run
const only = process.argv.slice(2).map((p) => path.resolve(p));
const files = [...new Set([...walk(CONTENT), ...only])];
const unitIds = new Set();
const parsed = files.map((f) => [f, load(f)]).filter(([, d]) => d);
for (const [, d] of parsed) if (d && d.lessons && d.items) unitIds.add(d.id);

for (const [f, d] of parsed) {
  const r = rel(f);
  const report = only.length === 0 || only.includes(f);
  const before = [errors.length, warnings.length];
  if (/\/units\//.test(r)) checkUnit(f, d);
  else if (/\/deck\//.test(r)) checkDeck(f, d);
  else if (/ja\/kana\.json$/.test(r)) checkKana(f, d);
  else if (/\/checkpoints\//.test(r)) checkCheckpoint(f, d, unitIds);
  else if (/\/practice\//.test(r)) {
    /* validated by validate-practice.mjs */
  } else if (/sections\.json$/.test(r)) {
    /* validated by build-manifest */
  } else warn(f, 'unrecognized content file location');
  if (!report) {
    errors.length = before[0];
    warnings.length = before[1];
  }
}

for (const w of warnings) console.log(`WARN  ${w}`);
for (const e of errors) console.log(`ERROR ${e}`);
console.log(`checked ${only.length || parsed.length} file(s): ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
