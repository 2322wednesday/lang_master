#!/usr/bin/env node
// Validates a Lang Master curriculum blueprint (docs/curriculum/{ja,en}*.json).
// Usage: node scripts/validate-curriculum.mjs <ja|en> <file.json>
// Exit code 1 when there are errors. Warnings never fail the run.
import fs from 'node:fs';

const [, , lang, file] = process.argv;
if (!['ja', 'en', 'toeic'].includes(lang) || !file) {
  console.error('usage: node scripts/validate-curriculum.mjs <ja|en|toeic> <file.json>');
  process.exit(2);
}

let data;
try {
  data = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`ERROR: cannot parse ${file}: ${e.message}`);
  process.exit(1);
}

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isArr = Array.isArray;

function requireKeys(obj, keys, ctx) {
  if (!obj || typeof obj !== 'object') return err(`${ctx}: not an object`);
  for (const k of keys) if (!(k in obj)) err(`${ctx}: missing "${k}"`);
}
function splitPipe(s) {
  return String(s).split('|').map((x) => x.trim());
}
function countRange(arr, min, max, ctx, name) {
  const n = isArr(arr) ? arr.length : 0;
  if (n < min || n > max) warn(`${ctx}: ${name} count ${n} outside recommended ${min}-${max}`);
}

const HIRA = /[\u3041-\u309f]/;
const KATA = /[\u30a1-\u30fa\u30fc]/; // includes ー
const KANJI = /[\u4e00-\u9faf\u3400-\u4dbf々]/;

// ---------------------------------------------------------------- JA
function validateJa() {
  requireKeys(data, ['overview_ko', 'kana_lessons', 'sections', 'checkpoints'], 'root');
  const unitOrder = [];
  const unitIds = new Set();
  for (const [si, s] of (data.sections || []).entries()) {
    requireKeys(s, ['id', 'title_ko', 'units'], `sections[${si}]`);
    for (const u of s.units || []) {
      if (unitIds.has(u.id)) err(`unit ${u.id}: duplicate unit id`);
      unitIds.add(u.id);
      unitOrder.push(u);
    }
  }
  if (unitOrder.length < 24 || unitOrder.length > 40) warn(`total units ${unitOrder.length} (expected ~30-34)`);

  // ---- kana lessons
  const taught = new Set(); // individual kana characters taught so far ('ー' is added with katakana)
  const kanaIds = new Set();
  let katakanaUnlockIdx = Infinity;
  for (const [i, l] of (data.kana_lessons || []).entries()) {
    const ctx = `kana_lessons[${i}](${l.id})`;
    requireKeys(l, ['id', 'script', 'title_ko', 'chars', 'practice_words'], ctx);
    if (kanaIds.has(l.id)) err(`${ctx}: duplicate id`);
    kanaIds.add(l.id);
    if (!['hiragana', 'katakana'].includes(l.script)) err(`${ctx}: script must be hiragana|katakana`);
    if ('unlock_after_unit' in l && l.unlock_after_unit && !unitIds.has(l.unlock_after_unit))
      err(`${ctx}: unlock_after_unit "${l.unlock_after_unit}" is not a unit id`);
    if (l.script === 'katakana') {
      const idx = l.unlock_after_unit ? unitOrder.findIndex((u) => u.id === l.unlock_after_unit) + 1 : 0;
      katakanaUnlockIdx = Math.min(katakanaUnlockIdx, idx);
    }
    for (const c of l.chars || []) for (const ch of String(c)) taught.add(ch);
    if (l.script === 'katakana') taught.add('ー');
    countRange(l.practice_words, 3, 10, ctx, 'practice_words');
    for (const w of l.practice_words || []) {
      const [kana, meaning] = splitPipe(w);
      if (!isStr(kana) || !isStr(meaning)) {
        err(`${ctx}: practice word "${w}" must be "かな|뜻"`);
        continue;
      }
      for (const ch of kana) {
        if ((HIRA.test(ch) || KATA.test(ch)) && !taught.has(ch))
          err(`${ctx}: practice word "${kana}" uses "${ch}" which is not taught yet`);
        if (KANJI.test(ch)) err(`${ctx}: practice word "${kana}" contains kanji`);
      }
    }
  }

  // ---- units
  const seenVocab = new Map();
  const seenExpr = new Map();
  const seenKanji = new Map();
  unitOrder.forEach((u, idx) => {
    const ctx = `unit ${u.id}`;
    requireKeys(
      u,
      ['id', 'title_ko', 'can_do_ko', 'scenario_ko', 'show_ko_pron', 'jlpt', 'vocab', 'expressions', 'grammar', 'kanji', 'dialogue_scenarios'],
      ctx,
    );
    if (!/^ja-u\d{2}$/.test(u.id || '')) warn(`${ctx}: id should look like ja-u01`);
    if (typeof u.show_ko_pron !== 'boolean') err(`${ctx}: show_ko_pron must be boolean`);
    if (!['N5', 'N4'].includes(u.jlpt)) err(`${ctx}: jlpt must be N5|N4`);
    countRange(u.vocab, 10, 16, ctx, 'vocab');
    countRange(u.expressions, 4, 8, ctx, 'expressions');
    countRange(u.grammar, 1, 3, ctx, 'grammar');
    countRange(u.kanji, 0, 5, ctx, 'kanji');
    for (const v of u.vocab || []) {
      const p = splitPipe(v);
      if (p.length !== 3 || !p.every(isStr)) {
        err(`${ctx}: vocab "${v}" must be "表記|よみ|뜻"`);
        continue;
      }
      if (KANJI.test(p[1]) || /[a-z]/i.test(p[1])) err(`${ctx}: vocab "${v}" reading must be kana only`);
      if (idx < katakanaUnlockIdx && KATA.test(p[0]))
        warn(`${ctx}: vocab "${v}" uses katakana before katakana lessons unlock`);
      const key = `${p[0]}|${p[1]}`;
      if (seenVocab.has(key)) err(`${ctx}: vocab "${p[0]}" duplicates ${seenVocab.get(key)}`);
      else seenVocab.set(key, u.id);
    }
    for (const e of u.expressions || []) {
      const p = splitPipe(e);
      if (p.length !== 3 || !p.every(isStr)) {
        err(`${ctx}: expression "${e}" must be "表現|よみ|뜻"`);
        continue;
      }
      if (seenExpr.has(p[0])) err(`${ctx}: expression "${p[0]}" duplicates ${seenExpr.get(p[0])}`);
      else seenExpr.set(p[0], u.id);
      if (seenVocab.has(`${p[0]}|${p[1]}`)) warn(`${ctx}: expression "${p[0]}" also appears as vocab`);
    }
    for (const g of u.grammar || []) if (!isStr(g)) err(`${ctx}: empty grammar entry`);
    for (const k of u.kanji || []) {
      const p = splitPipe(k);
      if (p.length !== 4 || !isStr(p[0]) || !isStr(p[1])) {
        err(`${ctx}: kanji "${k}" must be "字|한자음(훈 음)|音読み|訓読み" (use - when none)`);
        continue;
      }
      if ([...p[0]].length !== 1 || !KANJI.test(p[0])) err(`${ctx}: kanji "${p[0]}" must be one kanji character`);
      if (seenKanji.has(p[0])) err(`${ctx}: kanji "${p[0]}" duplicates ${seenKanji.get(p[0])}`);
      else seenKanji.set(p[0], u.id);
    }
    if (!isArr(u.dialogue_scenarios) || u.dialogue_scenarios.length === 0) err(`${ctx}: needs dialogue_scenarios`);
  });

  // ---- checkpoints
  const cpIds = new Set();
  for (const [i, c] of (data.checkpoints || []).entries()) {
    const ctx = `checkpoints[${i}](${c.id})`;
    requireKeys(c, ['id', 'after_unit', 'level', 'title_ko', 'question_mix'], ctx);
    if (cpIds.has(c.id)) err(`${ctx}: duplicate id`);
    cpIds.add(c.id);
    if (!unitIds.has(c.after_unit)) err(`${ctx}: after_unit "${c.after_unit}" is not a unit id`);
    if (!['N5', 'N4'].includes(c.level)) err(`${ctx}: level must be N5|N4`);
    let total = 0;
    for (const q of c.question_mix || []) {
      if (!isStr(q.section) || !isStr(q.question_type) || !Number.isInteger(q.count) || q.count < 1)
        err(`${ctx}: bad question_mix entry ${JSON.stringify(q)}`);
      total += q.count || 0;
    }
    if (total < 10) warn(`${ctx}: only ${total} questions`);
  }

  const kanjiTotal = seenKanji.size;
  const vocabTotal = seenVocab.size + seenExpr.size;
  console.log(
    `JA summary: ${data.sections?.length} sections, ${unitOrder.length} units, ${data.kana_lessons?.length} kana lessons, ` +
      `${seenVocab.size} vocab + ${seenExpr.size} expressions = ${vocabTotal}, ${kanjiTotal} kanji, ${data.checkpoints?.length} checkpoints`,
  );
}

// ---------------------------------------------------------------- EN
function validateEn() {
  requireKeys(data, ['overview_ko', 'path_design_ko', 'sections', 'vocab_deck'], 'root');
  const units = [];
  const ids = new Set();
  for (const [si, s] of (data.sections || []).entries()) {
    requireKeys(s, ['id', 'title_ko', 'units'], `sections[${si}]`);
    for (const u of s.units || []) {
      if (ids.has(u.id)) err(`unit ${u.id}: duplicate unit id`);
      ids.add(u.id);
      units.push(u);
    }
  }
  const byStrand = { conversation: 0, academic: 0, business: 0 };
  const norm = (s) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').replace(/[.!?,]+$/, '').trim();
  const seenExpr = new Map();
  const seenVocab = new Map();
  for (const u of units) {
    const ctx = `unit ${u.id}`;
    requireKeys(
      u,
      ['id', 'strand', 'title_ko', 'can_do_ko', 'scenario_ko', 'expressions', 'vocabulary', 'pitfalls', 'dialogue_scenarios', 'roleplay_prompt_idea'],
      ctx,
    );
    if (!(u.strand in byStrand)) err(`${ctx}: strand must be conversation|academic|business`);
    else byStrand[u.strand]++;
    if (!/^en-[cab]\d{2}$/.test(u.id || '')) warn(`${ctx}: id should look like en-c01 / en-a01 / en-b01`);
    countRange(u.expressions, 10, 12, ctx, 'expressions');
    countRange(u.vocabulary, 6, 10, ctx, 'vocabulary');
    countRange(u.pitfalls, 2, 4, ctx, 'pitfalls');
    for (const e of u.expressions || []) {
      const p = splitPipe(e);
      if (p.length !== 4 || !p.every(isStr)) {
        err(`${ctx}: expression "${e}" must be "expression | 뜻 | register | 메모"`);
        continue;
      }
      if (!['casual', 'neutral', 'formal'].includes(p[2].toLowerCase())) err(`${ctx}: expression "${p[0]}" register "${p[2]}" invalid`);
      const k = norm(p[0]);
      if (seenExpr.has(k)) err(`${ctx}: expression "${p[0]}" duplicates ${seenExpr.get(k)}`);
      else seenExpr.set(k, u.id);
    }
    for (const v of u.vocabulary || []) {
      const p = splitPipe(v);
      if (p.length !== 3 || !p.every(isStr)) {
        err(`${ctx}: vocabulary "${v}" must be "word | 품사 | 뜻"`);
        continue;
      }
      const k = norm(p[0]);
      if (seenVocab.has(k)) err(`${ctx}: vocabulary "${p[0]}" duplicates ${seenVocab.get(k)}`);
      else seenVocab.set(k, u.id);
    }
    for (const p of u.pitfalls || []) if (!/→/.test(p)) err(`${ctx}: pitfall "${p}" must contain "✗ ... → ✓ ..."`);
    if (!isArr(u.dialogue_scenarios) || u.dialogue_scenarios.length === 0) err(`${ctx}: needs dialogue_scenarios`);
  }
  if (units.length !== 36) warn(`expected 36 units, got ${units.length}`);
  for (const [k, n] of Object.entries(byStrand)) if (n !== 12) warn(`strand ${k}: ${n} units (expected 12)`);

  const deckSeen = new Map();
  let deckWords = 0;
  const setIds = new Set();
  for (const [i, s] of (data.vocab_deck || []).entries()) {
    const ctx = `vocab_deck[${i}](${s.id})`;
    requireKeys(s, ['id', 'title_ko', 'words'], ctx);
    if (setIds.has(s.id)) err(`${ctx}: duplicate set id`);
    setIds.add(s.id);
    countRange(s.words, 15, 25, ctx, 'words');
    for (const w of s.words || []) {
      const p = splitPipe(w);
      if (p.length !== 3 || !p.every(isStr)) {
        err(`${ctx}: word "${w}" must be "word|품사|뜻"`);
        continue;
      }
      const k = norm(p[0]);
      if (deckSeen.has(k)) err(`${ctx}: deck word "${p[0]}" duplicates ${deckSeen.get(k)}`);
      else deckSeen.set(k, s.id);
      if (seenVocab.has(k)) err(`${ctx}: deck word "${p[0]}" duplicates unit vocabulary in ${seenVocab.get(k)}`);
      deckWords++;
    }
  }
  console.log(
    `EN summary: ${data.sections?.length} sections, ${units.length} units (${JSON.stringify(byStrand)}), ` +
      `${seenExpr.size} expressions, ${seenVocab.size} unit vocab, deck ${data.vocab_deck?.length} sets / ${deckWords} words`,
  );
}

// ---------------------------------------------------------------- TOEIC deck
function validateToeic() {
  requireKeys(data, ['overview_ko', 'sets'], 'root');
  const norm = (s) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').replace(/[.!?,]+$/, '').trim();
  const seen = new Map();
  const ids = new Set();
  let total = 0;
  for (const [i, set] of (data.sets || []).entries()) {
    const ctx = `sets[${i}](${set.id})`;
    requireKeys(set, ['id', 'title_ko', 'theme', 'words'], ctx);
    if (!/^en-t\d{2}$/.test(set.id || '')) err(`${ctx}: id must look like en-t01`);
    if (ids.has(set.id)) err(`${ctx}: duplicate set id`);
    ids.add(set.id);
    countRange(set.words, 15, 25, ctx, 'words');
    for (const w of set.words || []) {
      const p = splitPipe(w);
      if (p.length !== 5 || !p.slice(0, 3).every(isStr) || !p.slice(3).every((x) => typeof x === 'string' && x.length > 0)) {
        err(`${ctx}: word "${w}" must be "word | 품사 | 한국어 뜻 | 빈출 표현 | 파생어/유의어" (use - when empty)`);
        continue;
      }
      const k = norm(p[0]);
      if (seen.has(k)) err(`${ctx}: word "${p[0]}" duplicates ${seen.get(k)}`);
      else seen.set(k, set.id);
      total++;
    }
  }
  if ((data.sets || []).length < 20) warn(`only ${(data.sets || []).length} sets (expected ~30)`);
  // overlap with the English curriculum (resolved later by dedup)
  const enPath = new URL('../docs/curriculum/en.json', import.meta.url);
  if (fs.existsSync(enPath)) {
    const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));
    const enWords = new Map();
    for (const s of en.sections || []) for (const u of s.units || []) for (const v of u.vocabulary || []) enWords.set(norm(splitPipe(v)[0]), u.id);
    for (const d of en.vocab_deck || []) for (const w of d.words || []) enWords.set(norm(splitPipe(w)[0]), d.id);
    let overlap = 0;
    for (const [k, setId] of seen) if (enWords.has(k)) { overlap++; warn(`overlap: "${k}" (${setId}) also in en curriculum ${enWords.get(k)}`); }
    console.log(`overlap with en curriculum: ${overlap}`);
  }
  console.log(`TOEIC summary: ${(data.sets || []).length} sets, ${total} words`);
}

if (lang === 'ja') validateJa();
else if (lang === 'en') validateEn();
else validateToeic();

for (const w of warnings) console.log(`WARN: ${w}`);
for (const e of errors) console.log(`ERROR: ${e}`);
console.log(`${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
