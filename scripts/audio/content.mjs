// The content files in course order, as linesOf() (src/lib/audioLines.ts) takes them, and the folders of the voice
// scripts. Shared by lines.mjs and build-packs.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dir = (env, fallback) => (process.env[env] ? path.resolve(process.env[env]) : path.join(ROOT, fallback));

/** Content tree (CONTENT_DIR checks a staging tree, like validate-content.mjs). */
export const CONTENT_DIR = dir('CONTENT_DIR', 'src/content');
/** Recorded clips: clips.json and <lang>/<clipId>.mp3 (committed). */
export const AUDIO_DIR = dir('AUDIO_DIR', 'audio');
/** Where the app loads them from: index.json and the packs (derived, not committed). */
export const AUDIO_OUT = dir('AUDIO_OUT', 'public/audio');

const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

/** Course order: kana, Japanese units and checkpoints, English units, decks, then practice packs. */
export function contentFiles(root = CONTENT_DIR) {
  const listed = fs.existsSync(path.join(root, 'sections.json')) ? read(path.join(root, 'sections.json')) : {};
  const units = (lang) => (listed[lang]?.sections ?? []).flatMap((s) => s.units.map((u) => u.id));
  /** the files of a folder: the ones sections.json lists first, in its order, then the rest by name */
  const load = (kind, folder, order = []) => {
    const d = path.join(root, folder);
    const ids = new Set(fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort() : []);
    const known = order.filter((id) => ids.delete(id));
    return [...known, ...ids].map((id) => ({ kind, data: read(path.join(d, `${id}.json`)) }));
  };
  const kana = path.join(root, 'ja/kana.json');
  return [
    ...(fs.existsSync(kana) ? [{ kind: 'kana', data: read(kana) }] : []),
    ...load('unit', 'ja/units', units('ja')),
    ...load('checkpoint', 'ja/checkpoints', (listed.ja?.checkpoints ?? []).map((c) => c.id)),
    ...load('unit', 'en/units', units('en')),
    ...load('deck', 'en/deck', (listed.en?.deck ?? []).map((d) => d.id)),
    ...load('practice', 'ja/practice'),
    ...load('practice', 'en/practice'),
  ];
}

/** audio/clips.json, or null when nothing has been recorded yet. */
export function readClips(root = AUDIO_DIR) {
  const p = path.join(root, 'clips.json');
  return fs.existsSync(p) ? read(p) : null;
}
