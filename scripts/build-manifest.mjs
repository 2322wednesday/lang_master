#!/usr/bin/env node
// Builds src/content/manifest.json (CourseManifest) from src/content/sections.json and the content files.
// Units/deck sets listed in sections.json without a content file are marked pending ("준비 중").
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const C = path.join(ROOT, 'src/content');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const exists = (p) => fs.existsSync(p);

const sections = read(path.join(C, 'sections.json'));

function unitMeta(lang, u) {
  const file = path.join(C, lang, 'units', `${u.id}.json`);
  if (!exists(file)) {
    return { id: u.id, lang, title: u.title, canDo: u.canDo ?? '', strand: u.strand, jlpt: u.jlpt, lessons: [], itemCount: 0, pending: true };
  }
  const d = read(file);
  return {
    id: d.id,
    lang,
    title: d.title,
    canDo: d.canDo,
    strand: d.strand,
    jlpt: d.jlpt,
    lessons: d.lessons.map((l) => ({ id: l.id, title: l.title, ...(l.dialogue ? { story: true } : {}) })),
    itemCount: d.items.length,
  };
}

function sectionList(lang) {
  return (sections[lang]?.sections ?? []).map((s) => ({
    id: s.id,
    title: s.title,
    description: s.description ?? '',
    units: s.units.map((u) => unitMeta(lang, u)),
  }));
}

const deck = (sections.en?.deck ?? []).map((d) => {
  const file = path.join(C, 'en', 'deck', `${d.id}.json`);
  if (!exists(file)) return { id: d.id, title: d.title, theme: d.theme ?? '', count: 0, pending: true };
  const x = read(file);
  return { id: x.id, title: x.title, theme: x.theme ?? '', count: x.items.length };
});

const kanaFile = path.join(C, 'ja', 'kana.json');
// chars: number of new characters — a lesson with more than 7 is played in parts (engine/kana.ts), and
// Today / Path show the part ("(2/4)") from this count without loading kana.json
const kanaLessons = exists(kanaFile)
  ? read(kanaFile).lessons.map((l) => ({
      id: l.id,
      script: l.script,
      title: l.title,
      chars: (l.chars ?? []).length,
      ...(l.unlockAfterUnit ? { unlockAfterUnit: l.unlockAfterUnit } : {}),
    }))
  : [];

const checkpoints = (sections.ja?.checkpoints ?? []).filter((c) => exists(path.join(C, 'ja', 'checkpoints', `${c.id}.json`)));

const manifest = {
  version: JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version,
  generatedAt: new Date().toISOString(),
  en: { sections: sectionList('en'), deck },
  ja: { sections: sectionList('ja'), kanaLessons, checkpoints },
};
// `npm run build` runs this script first (prebuild): keep the file — and its generatedAt, shown in 설정 › 정보
// as the content date — untouched when nothing but the timestamp would change
const out = path.join(C, 'manifest.json');
const previous = exists(out) ? (() => { try { return read(out); } catch { return null; } })() : null;
const sameContent = previous && JSON.stringify({ ...previous, generatedAt: '' }) === JSON.stringify({ ...manifest, generatedAt: '' });
if (sameContent) manifest.generatedAt = previous.generatedAt;
else fs.writeFileSync(out, JSON.stringify(manifest, null, 1) + '\n');
const count = (l) => manifest[l].sections.flatMap((s) => s.units);
console.log(
  `manifest: en ${count('en').filter((u) => !u.pending).length}/${count('en').length} units, deck ${deck.filter((d) => !d.pending).length}/${deck.length}; ` +
    `ja ${count('ja').filter((u) => !u.pending).length}/${count('ja').length} units, kana ${kanaLessons.length} lessons, ${checkpoints.length} checkpoints`,
);
