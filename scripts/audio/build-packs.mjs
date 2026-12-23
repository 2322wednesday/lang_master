#!/usr/bin/env node
// Puts the recorded clips (audio/, committed) into the files the app loads (public/audio/, derived):
//   <pack>.<hash8>.bin   the clips of one content file, one after another; the hash names the content
//   index.json           { v: 1, voices, packs: [{ id, lang, file, bytes, clips }],
//                          keys: { <line key>: [index of the pack, first byte, bytes, ms] } }
// Usage: node scripts/audio/build-packs.mjs   (runs before `npm run dev` and `npm run build`)
// The same clips always give the same files. A line without a clip is only counted — the device voice says it —
// but a clip that does not match clips.json stops the build. AUDIO_DIR, AUDIO_OUT and CONTENT_DIR point it elsewhere.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { linesOf } from '../../src/lib/audioLines.ts';
import { clipText, lineKey, VOICE_IDS } from '../../src/lib/spoken.ts';
import { AUDIO_DIR, AUDIO_OUT, contentFiles, readClips } from './content.mjs';

const problems = [];
const recorded = readClips() ?? { version: 1, voices: {}, clips: {} };
if (recorded.version !== 1 || !recorded.clips || typeof recorded.clips !== 'object') {
  console.error('ERROR audio/clips.json: expected { "version": 1, "voices": {…}, "clips": {…} }');
  process.exit(1);
}
const lines = linesOf(contentFiles());

/** Bytes of a recorded clip, or undefined with a problem noted. */
function clipBytes(id, c) {
  const name = `audio/${c.lang}/${id}.mp3`;
  if (lineKey(c.lang, c.text, c.voice) !== id) return void problems.push(`${id}: clips.json says "${c.text}" (${c.lang}, ${c.voice}), which has another key`);
  if (!(c.ms > 0)) return void problems.push(`${id}: no length (ms) in clips.json`);
  let data;
  try {
    data = fs.readFileSync(path.join(AUDIO_DIR, c.lang, `${id}.mp3`));
  } catch {
    return void problems.push(`${name}: listed in clips.json, but there is no such file ("${c.text}")`);
  }
  if (data.length !== c.bytes) return void problems.push(`${name}: ${data.length} bytes, but clips.json says ${c.bytes}`);
  return data;
}
const data = new Map(Object.entries(recorded.clips).map(([id, c]) => [id, clipBytes(id, c)]));

/** pack id → what goes into its file */
const packs = new Map();
const keys = {};
let missing = 0;
const orphans = [];
const used = new Set(lines.map((l) => l.key));
for (const l of lines) {
  const c = recorded.clips[l.key];
  if (!c) {
    missing++;
    orphans.push(l);
    continue;
  }
  if (clipText(c.lang, c.text) !== clipText(l.lang, l.text)) problems.push(`${l.key}: "${l.text}" and the recorded "${c.text}" share this key`);
  const bytes = data.get(l.key);
  if (!bytes) continue;
  let p = packs.get(l.pack);
  if (!p) packs.set(l.pack, (p = { index: packs.size, id: l.pack, lang: l.lang, parts: [], bytes: 0 }));
  const entry = [p.index, p.bytes, bytes.length, Math.round(c.ms)];
  for (const k of [...(l.voiced ? [l.key] : []), ...(l.aliases ?? [])]) keys[k] = entry;
  p.parts.push(bytes);
  p.bytes += bytes.length;
}
// a text whose usual voice has changed keeps its older recording until the new one is there
for (const l of orphans) {
  const id = VOICE_IDS.map((v) => lineKey(l.lang, l.text, v)).find((k) => data.get(k));
  const plainKeys = (l.aliases ?? []).filter((k) => !keys[k]);
  if (!id || !plainKeys.length) continue;
  used.add(id);
  const bytes = data.get(id);
  let entry = keys[id];
  if (!entry) {
    let p = packs.get(l.pack);
    if (!p) packs.set(l.pack, (p = { index: packs.size, id: l.pack, lang: l.lang, parts: [], bytes: 0 }));
    entry = [p.index, p.bytes, bytes.length, Math.round(recorded.clips[id].ms)];
    p.parts.push(bytes);
    p.bytes += bytes.length;
  }
  for (const k of plainKeys) keys[k] = entry;
}
if (problems.length) {
  for (const p of problems) console.error(`ERROR ${p}`);
  console.error(`${problems.length} problem(s) in ${path.relative(process.cwd(), AUDIO_DIR) || AUDIO_DIR}: nothing was written`);
  process.exit(1);
}

fs.mkdirSync(AUDIO_OUT, { recursive: true });
const listed = [];
let written = 0;
for (const p of packs.values()) {
  const body = Buffer.concat(p.parts);
  const file = `${p.id}.${crypto.createHash('sha256').update(body).digest('hex').slice(0, 8)}.bin`;
  const to = path.join(AUDIO_OUT, file);
  // the name says what is in it: a file that is there already needs no writing
  if (fs.statSync(to, { throwIfNoEntry: false })?.size !== body.length) {
    fs.writeFileSync(to, body);
    written++;
  }
  listed.push({ id: p.id, lang: p.lang, file, bytes: p.bytes, clips: p.parts.length });
}
const index = JSON.stringify({ v: 1, voices: recorded.voices ?? {}, packs: listed, keys });
const indexFile = path.join(AUDIO_OUT, 'index.json');
if (!fs.existsSync(indexFile) || fs.readFileSync(indexFile, 'utf8') !== index) fs.writeFileSync(indexFile, index);
// packs of earlier builds
const current = new Set(listed.map((p) => p.file));
for (const f of fs.readdirSync(AUDIO_OUT)) if (/\.[0-9a-f]{8}\.bin$/.test(f) && !current.has(f)) fs.rmSync(path.join(AUDIO_OUT, f));

const unused = Object.keys(recorded.clips).filter((id) => !used.has(id)).length;
const total = listed.reduce((n, p) => n + p.bytes, 0);
console.log(
  listed.length
    ? `audio: ${lines.length - missing} clips in ${listed.length} packs (${(total / 1e6).toFixed(1)} MB, ${written} written)` +
        `${missing ? `; ${missing} lines have no clip in their voice (another recording or the device voice says them)` : ''}${unused ? `; ${unused} recorded clips are not used any more` : ''}`
    : `audio: no recorded clips yet, the device voice says all ${lines.length} lines`,
);
