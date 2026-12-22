#!/usr/bin/env node
// Validates Lang Master content files under src/content/** against src/types/content.ts rules.
// Usage:
//   node scripts/validate-content.mjs                # everything
//   node scripts/validate-content.mjs <file.json>... # only these files (global id checks still load all)
// Exit code 1 when any ERROR is found. WARNs never fail.
import fs from 'node:fs';
import path from 'node:path';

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
    for (const a of it.avoid ?? []) {
      if (!isStr(a.wrong) || !isStr(a.right) || !isStr(a.why)) err(f, `${ctx}: avoid entries need wrong + right + why`);
      else if (a.wrong.trim() === a.right.trim()) err(f, `${ctx}: avoid entry wrong === right`);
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
    claimId(f, q.id, `${ctx}.questions[${i}]`);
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
