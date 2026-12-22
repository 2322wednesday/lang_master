#!/usr/bin/env node
// Validates langmaster.practice.v1 JSON (practice items generated in a Claude chat) before it is
// added to src/content/<lang>/practice/<unit_id>.json. Same rules as src/ai/practice.ts.
// Usage: node scripts/validate-practice.mjs [file.json ...]   (no args: all bundled packs; exit 1 on errors)
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TYPES = new Set(['mcq', 'cloze', 'order', 'translate']);
const REGISTERS = new Set(['casual', 'neutral', 'formal']);
const KANA_ONLY = /^[\u3040-\u309f\u30a0-\u30ffー・、。！？!?「」『』（）()\s〜~…]+$/;
const HANGUL = /[\uac00-\ud7a3\u3131-\u318e]/;
const norm = (s) => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
const str = (v) => typeof v === 'string' && v.trim().length > 0;

function tokensSpell(tokens, answer) {
  const strip = (x) => norm(x).replace(/[.,!?。、！？]/g, '');
  const target = strip(answer);
  const parts = tokens.map(strip);
  const used = parts.map(() => false);
  const go = (pos, count) => {
    if (pos === target.length) return count === parts.length;
    for (let i = 0; i < parts.length; i++) {
      if (used[i] || !parts[i] || !target.startsWith(parts[i], pos)) continue;
      used[i] = true;
      if (go(pos + parts[i].length, count + 1)) return true;
      used[i] = false;
    }
    return false;
  };
  return go(0, 0);
}

function unitIds() {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(root, 'src/content/manifest.json'), 'utf8'));
    return new Set(['en', 'ja'].flatMap((l) => (m[l]?.sections ?? []).flatMap((s) => s.units.map((u) => u.id))));
  } catch {
    return null;
  }
}

function check(file) {
  const errors = [];
  const warns = [];
  let d;
  try {
    d = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return { errors: [`JSON parse error: ${e.message}`], warns };
  }
  if (d.schema !== 'langmaster.practice.v1') errors.push('schema must be "langmaster.practice.v1"');
  if (d.lang !== 'en' && d.lang !== 'ja') errors.push('lang must be "en" or "ja"');
  if (!/^(en|ja)-[a-z]+\d{2}$/.test(d.unit_id ?? '')) errors.push(`bad unit_id "${d.unit_id}"`);
  else if (!d.unit_id.startsWith(`${d.lang}-`)) errors.push('unit_id does not match lang');
  const known = unitIds();
  if (known && d.unit_id && !known.has(d.unit_id)) warns.push(`unit ${d.unit_id} is not in the manifest`);
  if (!Array.isArray(d.items) || !d.items.length) errors.push('items must be a non-empty array');
  const ids = new Set();
  (d.items ?? []).forEach((it, i) => {
    const at = `item #${i + 1}${it?.id ? ` (${it.id})` : ''}`;
    if (!str(it?.id)) errors.push(`${at}: missing id`);
    else if (ids.has(it.id)) errors.push(`${at}: duplicate id`);
    else ids.add(it.id);
    if (it?.id && d.unit_id && !it.id.startsWith(`${d.unit_id}-`)) warns.push(`${at}: id should start with ${d.unit_id}-`);
    if (!TYPES.has(it?.type)) return errors.push(`${at}: bad type "${it?.type}"`);
    if (it.type === 'mcq') {
      if (!Array.isArray(it.choices) || it.choices.length < 2 || it.choices.length > 6 || !it.choices.every(str)) errors.push(`${at}: choices must be 2-6 non-empty strings`);
      else if (new Set(it.choices.map(norm)).size !== it.choices.length) errors.push(`${at}: duplicate choices`);
      if (!Number.isInteger(it.answer) || it.answer < 0 || it.answer >= (it.choices?.length ?? 0)) errors.push(`${at}: answer index out of range`);
      if (!str(it.question) && !str(it.prompt_ko)) errors.push(`${at}: missing question`);
    } else if (it.type === 'cloze') {
      if (!str(it.sentence) || (it.sentence.match(/___/g) ?? []).length !== 1) errors.push(`${at}: sentence needs exactly one ___`);
      if (!str(it.answer)) errors.push(`${at}: missing answer`);
    } else if (it.type === 'order') {
      if (!Array.isArray(it.tokens) || it.tokens.length < 2 || !it.tokens.every(str)) errors.push(`${at}: tokens must be >= 2 strings`);
      else if (!str(it.answer) || !tokensSpell(it.tokens, it.answer)) errors.push(`${at}: tokens do not spell the answer`);
    } else if (it.type === 'translate') {
      if (!str(it.source_ko)) errors.push(`${at}: missing source_ko`);
      if (!str(it.answer)) errors.push(`${at}: missing answer`);
    }
    if (it.accept !== undefined && (!Array.isArray(it.accept) || !it.accept.every((a) => typeof a === 'string'))) errors.push(`${at}: accept must be a string array`);
    // optional: Korean meaning of each choice (same order), shown under every choice after answering
    if (it.choices_ko !== undefined) {
      if (it.type !== 'mcq') errors.push(`${at}: choices_ko only goes with mcq items`);
      else if (!Array.isArray(it.choices_ko) || !it.choices_ko.every((k) => typeof k === 'string'))
        errors.push(`${at}: choices_ko must be a string array`);
      else if (!Array.isArray(it.choices) || it.choices_ko.length !== it.choices.length)
        errors.push(`${at}: choices_ko must have one entry per choice (${it.choices?.length ?? 0})`);
      else
        it.choices_ko.forEach((k, j) => {
          const c = it.choices[j];
          // an English choice needs its Korean meaning; "" is for a choice that is already Korean
          if (typeof c === 'string' && /[A-Za-z]/.test(c) && !HANGUL.test(c) && !HANGUL.test(k)) warns.push(`${at}: choices_ko[${j}] should be the Korean meaning of "${c}"`);
          if (k.length > 60) warns.push(`${at}: choices_ko[${j}] is long (${k.length} chars) — keep it to a short line`);
        });
    }
    if (d.lang === 'ja' && str(it.reading) && !KANA_ONLY.test(it.reading)) errors.push(`${at}: reading must be kana only`);
    if (d.lang === 'en' && it.register !== undefined && !REGISTERS.has(it.register)) errors.push(`${at}: register must be casual|neutral|formal`);
    if (!str(it.explain_ko)) warns.push(`${at}: missing explain_ko`);
  });
  return { errors, warns };
}

// no arguments: every bundled pack under src/content/<lang>/practice/
let files = process.argv.slice(2);
if (!files.length) {
  const C = path.join(root, 'src/content');
  files = ['en', 'ja'].flatMap((l) => {
    const d = path.join(C, l, 'practice');
    return fs.existsSync(d) ? fs.readdirSync(d).filter((n) => n.endsWith('.json')).map((n) => path.join(d, n)) : [];
  });
  if (!files.length) console.log('no practice packs');
}
let bad = 0;
for (const f of files) {
  const { errors, warns } = check(f);
  for (const w of warns) console.log(`WARN  ${f}: ${w}`);
  for (const e of errors) console.log(`ERROR ${f}: ${e}`);
  console.log(`${f}: ${errors.length} error(s), ${warns.length} warning(s)`);
  if (errors.length) bad++;
}
process.exit(bad ? 1 : 0);
