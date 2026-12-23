#!/usr/bin/env node
// Lists every line the app can say (src/lib/audioLines.ts): the work list of the voice renderer.
// Usage:
//   node scripts/audio/lines.mjs                 # how many lines and characters there are, per language and kind
//   node scripts/audio/lines.mjs --missing       # only the ones audio/clips.json has no clip for yet
//   node scripts/audio/lines.mjs --out <file>    # also write the lines as JSON (with --missing: only those)
// CONTENT_DIR and AUDIO_DIR point it at other folders.
//
// The JSON, in course order:
//   { "version": 1, "lines": [ {
//     "key":     "1k2j3…",        clip id: record it to audio/<lang>/<key>.mp3 and list it under this id in clips.json
//     "lang":    "ja",            "en" | "ja"
//     "text":    "水をください。",  what to say (no ruby markup, sb/sth already read out)
//     "voice":   "f1",            "f1" | "m1" (main woman / man) | "f2" | "m2" (third person of a dialogue)
//     "pack":    "ja-u01",        content file that says it first; its clips are downloaded together
//     "kind":    "dialogue",      "kana" | "word" | "sentence" | "dialogue" | "gloss" | "sample"
//     "reading": "みずをください。",  ja: the whole text in kana — the recording must match it (absent when unknown;
//                                 digits stay digits)
//     "ko":      "물 주세요.",     Korean meaning, for context (often there)
//     "scene":   { "dialogue": "ja-u04-d1", "title": …, "setting": …, "speaker": …, "prev": … },
//                                 dialogue lines only; prev = the line before it (absent for the first one)
//     "voiced":  true,            the app asks for this very voice (dialogues, two-person listening, samples)
//     "aliases": ["9x8y…"]        other line keys that play this clip (build-packs.mjs needs them; ignore them)
//   } ] }
// audio/clips.json, which the renderer writes:
//   { "version": 1,
//     "voices": { "en": { "f1": { "name", "model", "credit" }, … }, "ja": { … } },
//     "clips":  { "<key>": { "lang", "voice", "text", "ms", "bytes" }, … } }     ms = length, bytes = size of the mp3
import fs from 'node:fs';
import path from 'node:path';
import { linesOf } from '../../src/lib/audioLines.ts';
import { contentFiles, readClips } from './content.mjs';

const args = process.argv.slice(2);
const at = args.indexOf('--out');
const out = at >= 0 ? args[at + 1] : null;
const missing = args.includes('--missing');
const known = new Set(['--missing', '--out']);
const stray = args.filter((a, i) => !known.has(a) && !(at >= 0 && i === at + 1));
if (stray.length || (at >= 0 && (!out || out.startsWith('--')))) {
  console.error(stray.length ? `unknown argument: ${stray[0]}` : '--out needs a file name');
  console.error('usage: node scripts/audio/lines.mjs [--missing] [--out <file>]');
  process.exit(2);
}

const warnings = [];
const all = linesOf(contentFiles(), (w) => warnings.push(w));
const have = readClips()?.clips ?? {};
const lines = missing ? all.filter((l) => !have[l.key]) : all;

const KINDS = ['kana', 'word', 'sentence', 'dialogue', 'gloss', 'sample'];
const chars = (list) => list.reduce((n, l) => n + [...l.text].length, 0);
const row = (label, list) => `${label.padEnd(12)}${String(list.length).padStart(6)} lines ${String(chars(list)).padStart(8)} characters`;
console.log(missing ? `not recorded yet: ${lines.length} of ${all.length} lines` : `${all.length} lines, ${all.filter((l) => have[l.key]).length} recorded`);
for (const lang of ['ja', 'en']) {
  const own = lines.filter((l) => l.lang === lang);
  console.log(row(lang, own));
  for (const kind of KINDS) {
    const list = own.filter((l) => l.kind === kind);
    if (list.length) console.log(row(`  ${kind}`, list));
  }
}
// what the renderer cannot tell from the text alone
const unread = lines.filter((l) => l.lang === 'ja' && !l.reading);
if (unread.length) console.log(`no kana reading: ${unread.map((l) => l.text).join(', ')}`);
const digits = lines.filter((l) => /\d/.test(l.reading ?? ''));
if (digits.length) console.log(`digits in the reading: ${digits.map((l) => l.text).join(', ')}`);
for (const w of warnings) console.log(`WARN  ${w}`);

if (out) {
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ version: 1, lines }, null, 1) + '\n');
  console.log(`wrote ${out}`);
}
