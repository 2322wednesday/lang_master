#!/usr/bin/env node
// Moves reviewed content from .staging/content into src/content (replacing older files with the same path)
// and normalizes small conventions: unit canDo sentences end in 해요체 ("~할 수 있어요.").
// Afterwards run: node scripts/sections-from-curriculum.mjs && node scripts/build-manifest.mjs
//                 node scripts/validate-content.mjs && node scripts/validate-practice.mjs
// Usage: node scripts/promote-staging.mjs [--clean]   (--clean deletes the staged copies after promoting)
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const STAGE = path.join(ROOT, '.staging/content');
const DEST = path.join(ROOT, 'src/content');
const clean = process.argv.includes('--clean');

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : d.name.endsWith('.json') ? [p] : [];
  });
}

/** "…말할 수 있다." → "…말할 수 있어요." (only this ending; other sentences are left alone). */
export const haeyo = (s) => (typeof s === 'string' ? s.replace(/수 있다\.?\s*$/, '수 있어요.') : s);

/** "漢字(かな)" runs → ruby markup "{漢字|かな}"; text already in ruby markup is left as is. */
export const rubyFromParens = (s) =>
  typeof s === 'string' ? s.replace(/([\u4e00-\u9faf\u3400-\u4dbf々]+)[(（]([\u3041-\u309fー]+)[)）]/g, '{$1|$2}') : s;

const files = walk(STAGE);
if (!files.length) {
  console.log('nothing staged');
  process.exit(0);
}
let n = 0;
for (const f of files) {
  const rel = path.relative(STAGE, f);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (e) {
    console.error(`SKIP ${rel}: invalid JSON (${e.message})`);
    continue;
  }
  if (data && Array.isArray(data.lessons) && Array.isArray(data.items)) {
    data.canDo = haeyo(data.canDo);
    // roleplay target expressions: "水(みず)をください" → "{水|みず}をください" (one ruby convention everywhere)
    const t = data.roleplay?.targetExpressions;
    if (data.lang === 'ja' && Array.isArray(t)) data.roleplay.targetExpressions = t.map(rubyFromParens);
  }
  const out = path.join(DEST, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const existed = fs.existsSync(out);
  fs.writeFileSync(out, JSON.stringify(data, null, 2) + '\n');
  console.log(`${existed ? 'replaced' : 'added   '} src/content/${rel}`);
  if (clean) fs.rmSync(f);
  n++;
}
console.log(`promoted ${n} file(s)${clean ? ' and removed the staged copies' : ''}`);
