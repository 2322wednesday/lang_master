#!/usr/bin/env node
// Writes src/content/sections.json (the course outline the manifest is built from) from the curriculum
// blueprints docs/curriculum/{ja,en,toeic}.json. Units without a content file stay "준비 중" (pending).
// Usage: node scripts/sections-from-curriculum.mjs [out.json]
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CUR = path.join(ROOT, 'docs/curriculum');
const out = process.argv[2] ?? path.join(ROOT, 'src/content/sections.json');
const read = (f) => JSON.parse(fs.readFileSync(path.join(CUR, f), 'utf8'));
const has = (f) => fs.existsSync(path.join(CUR, f));

/** "ja-cp1" → "ja-cp01" (content ids use two digits). */
export const cpId = (id) => id.replace(/^(ja-cp)(\d)$/, '$10$2');

const sections = { en: { sections: [], deck: [] }, ja: { sections: [], checkpoints: [] } };

if (has('ja.json')) {
  const ja = read('ja.json');
  sections.ja.sections = ja.sections.map((s) => ({
    id: s.id,
    title: s.title_ko,
    description: s.description_ko ?? '',
    units: s.units.map((u) => ({ id: u.id, title: u.title_ko, canDo: u.can_do_ko, jlpt: u.jlpt })),
  }));
  sections.ja.checkpoints = (ja.checkpoints ?? []).map((c) => ({ id: cpId(c.id), title: c.title_ko, level: c.level, afterUnit: c.after_unit }));
}
if (has('en.json')) {
  const en = read('en.json');
  sections.en.sections = en.sections.map((s) => ({
    id: s.id,
    title: s.title_ko,
    description: s.description_ko ?? '',
    units: s.units.map((u) => ({ id: u.id, title: u.title_ko, canDo: u.can_do_ko, strand: u.strand })),
  }));
  sections.en.deck.push(...(en.vocab_deck ?? []).map((d) => ({ id: d.id, title: d.title_ko, theme: d.theme ?? '' })));
}
if (has('toeic.json')) {
  const t = read('toeic.json');
  // TOEIC sets come first in the deck list (the learner's exam goal)
  sections.en.deck.unshift(...t.sets.map((d) => ({ id: d.id, title: d.title_ko, theme: d.theme ?? '' })));
}
fs.writeFileSync(out, JSON.stringify(sections, null, 1) + '\n');
const n = (l) => sections[l].sections.reduce((a, s) => a + s.units.length, 0);
console.log(`sections: ja ${n('ja')} units / ${sections.ja.checkpoints.length} checkpoints, en ${n('en')} units / ${sections.en.deck.length} deck sets → ${path.relative(ROOT, out)}`);
