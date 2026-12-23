// @vitest-environment node
// scripts/audio/lines.mjs and build-packs.mjs, run by Node as in the build, on temporary folders:
// the same lines as in the app, and packs that are complete, repeatable and refuse clips that do not match.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Lang } from '../types/content';
import { linesOf, type AudioLine } from './audioLines';
import { contentFiles } from './audioLines.fixture';
import type { AudioIndex } from './clips';
import { lineKey, usualVoice, type VoiceId } from './spoken';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-voices-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const at = (...p: string[]) => path.join(dir, ...p);
function write(file: string, body: string | Uint8Array) {
  fs.mkdirSync(path.dirname(at(file)), { recursive: true });
  fs.writeFileSync(at(file), body);
}
/** Runs a script on the temporary folders (content: the small course below, unless `real`). */
function run(script: string, args: string[] = [], real = false) {
  const env = { ...process.env, AUDIO_DIR: at('audio'), AUDIO_OUT: at('out'), ...(real ? {} : { CONTENT_DIR: at('content') }) };
  const r = spawnSync(process.execPath, [`scripts/audio/${script}.mjs`, ...args], { env, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

// ---------------------------------------------------------------- a small course

const item = (id: string, text: string, lang: Lang = 'en') => ({ id, lang, kind: 'expression', text, meaning: '뜻', examples: [] });
const unit = (id: string, lang: Lang, items: object[], dialogues: object[] = []) => ({ id, lang, items, grammar: [], exercises: [], dialogues, lessons: [] });

function course() {
  write('content/sections.json', JSON.stringify({ ja: { sections: [] }, en: { sections: [{ units: [{ id: 'en-c02' }, { id: 'en-c01' }, { id: 'en-c03' }] }] } }));
  write('content/en/units/en-c01.json', JSON.stringify(unit('en-c01', 'en', [item('en-c01-e01', 'Fair enough.'), item('en-c01-e02', 'Sounds good.')])));
  write(
    'content/en/units/en-c02.json',
    JSON.stringify(
      unit('en-c02', 'en', [item('en-c02-e01', 'Fair enough')], [
        { id: 'en-c02-d1', title: 'T', setting: 'S', speakers: { a: { name: 'A', gender: 'f' }, b: { name: 'B', gender: 'm' } }, lines: [{ speaker: 'a', text: 'Hi!', translation: '' }, { speaker: 'b', text: 'Hi!', translation: '' }], questions: [] },
      ]),
    ),
  );
}
type Clip = { lang: Lang; voice: VoiceId; text: string; ms: number; bytes: number };
/** Records lines (all of them, or what `pick` keeps): a few recognisable bytes each. */
function recordClips(pick: (l: AudioLine) => boolean = () => true, take = 1) {
  run('lines', ['--out', at('lines.json')]);
  const clips: Record<string, Clip> = {};
  for (const l of (JSON.parse(fs.readFileSync(at('lines.json'), 'utf8')) as { lines: AudioLine[] }).lines.filter(pick)) {
    const body = Buffer.from(`${l.voice}|${l.text}|${take}`.padEnd(40));
    write(`audio/${l.lang}/${l.key}.mp3`, body);
    clips[l.key] = { lang: l.lang, voice: l.voice, text: l.text, ms: 700, bytes: body.length };
  }
  save(clips);
  return clips;
}
const save = (clips: Record<string, Clip>, rest: object = {}) =>
  write('audio/clips.json', JSON.stringify({ version: 1, voices: { en: { f1: { name: 'Test', model: 'none', credit: 'nobody' } } }, clips, ...rest }));

const index = (out = 'out') => JSON.parse(fs.readFileSync(at(out, 'index.json'), 'utf8')) as AudioIndex;
const heard = (i: AudioIndex, key: string, out = 'out') => {
  const [p, from, length] = i.keys[key];
  return fs.readFileSync(at(out, i.packs[p].file)).subarray(from, from + length).toString().trim();
};
const snapshot = (out = 'out') => Object.fromEntries(fs.readdirSync(at(out)).sort().map((f) => [f, fs.readFileSync(at(out, f)).toString('base64')]));

describe('lines.mjs', () => {
  it('lists the lines of the real content, the same ones as the app looks up', () => {
    const r = run('lines', ['--out', at('all', 'lines.json')], true);
    expect([r.code, r.err]).toEqual([0, '']);
    const file = JSON.parse(fs.readFileSync(at('all', 'lines.json'), 'utf8')) as { version: number; lines: AudioLine[] };
    expect(file.version).toBe(1);
    const own = linesOf(contentFiles());
    expect(file.lines.map((l) => l.key).sort()).toEqual(own.map((l) => l.key).sort());
    // in course order: kana before the units, conversation unit 1 before the academic one, decks last
    const packs = [...new Set(file.lines.map((l) => l.pack))];
    expect(packs.slice(0, 4)).toEqual(['ja-app', 'en-app', 'ja-kana', 'ja-u01']);
    expect(packs.indexOf('en-c01')).toBeLessThan(packs.indexOf('en-a01'));
    expect(packs.indexOf('en-b01')).toBeLessThan(packs.indexOf('en-c02'));
    expect(packs.indexOf('en-t01')).toBeGreaterThan(packs.indexOf('en-b02'));
    expect(r.out).toMatch(new RegExp(`^${own.length} lines, 0 recorded`));
    for (const lang of ['ja', 'en'])
      expect(r.out).toMatch(new RegExp(`^${lang} +${own.filter((l) => l.lang === lang).length} lines +\\d+ characters$`, 'm'));
    expect(r.out).toMatch(/^ {2}dialogue +\d+ lines +\d+ characters$/m);
  });

  it('--missing lists what has not been recorded yet', () => {
    course();
    recordClips((l) => l.text !== 'Sounds good.');
    const r = run('lines', ['--missing', '--out', at('todo.json')]);
    expect(r.out).toMatch(/^not recorded yet: 1 of \d+ lines/);
    const { lines } = JSON.parse(fs.readFileSync(at('todo.json'), 'utf8')) as { lines: AudioLine[] };
    expect(lines.map((l) => [l.text, l.pack])).toEqual([['Sounds good.', 'en-c01']]);
  });

  it.each([[['--mising']], [['--out']], [['--out', '--missing']]])('refuses arguments it does not know: %j', (args) => {
    course();
    const r = run('lines', args);
    expect(r.code).toBe(2);
    expect(r.err).toContain('usage:');
  });
});

describe('build-packs.mjs', () => {
  beforeEach(course);

  it('without any recordings writes an empty index: the app uses the device voice', () => {
    const r = run('build-packs');
    expect([r.code, r.err]).toEqual([0, '']);
    expect(r.out).toContain('no recorded clips yet');
    expect(snapshot()).toEqual({ 'index.json': Buffer.from('{"v":1,"voices":{},"packs":[],"keys":{}}').toString('base64') });
  });

  it('puts every clip into the pack of the first file that says it, and finds it under each of its keys', () => {
    recordClips();
    const r = run('build-packs');
    expect([r.code, r.err]).toEqual([0, '']);
    const i = index();
    expect(i.voices.en?.f1?.credit).toBe('nobody');
    // course order: en-c02 comes first here, and says "Fair enough" first
    expect(i.packs.map((p) => [p.id, p.lang, p.clips])).toEqual([['ja-app', 'ja', 3], ['en-app', 'en', 3], ['en-c02', 'en', 3], ['en-c01', 'en', 1]]);
    for (const p of i.packs) {
      expect(p.file).toMatch(new RegExp(`^${p.id}\\.[0-9a-f]{8}\\.bin$`));
      expect(fs.statSync(at('out', p.file)).size).toBe(p.bytes);
    }
    expect(heard(i, lineKey('en', 'Fair enough'))).toMatch(/^[fm]1\|Fair enough\.\|1$/); // recorded with its full stop
    expect(heard(i, lineKey('en', 'Hi!', 'm1'))).toBe('m1|Hi!|1');
    expect(heard(i, lineKey('en', 'Hi!'))).toBe('f1|Hi!|1');
    expect(i.keys[lineKey('en', 'Hi!')][3]).toBe(700);
    // a line nobody in particular says needs no key with a voice
    expect(i.keys[lineKey('en', 'Sounds good.')]).toBeDefined();
    expect(['f1', 'm1'].filter((v) => i.keys[lineKey('en', 'Sounds good.', v as VoiceId)])).toEqual([]);
  });

  it('the same clips give the same files, and nothing is written twice', () => {
    recordClips();
    run('build-packs');
    const first = snapshot();
    const times = () => fs.readdirSync(at('out')).map((f) => fs.statSync(at('out', f)).mtimeMs);
    const before = times();
    const r = run('build-packs');
    expect(r.out).toContain('0 written');
    expect([snapshot(), times()]).toEqual([first, before]);
    fs.renameSync(at('out'), at('elsewhere'));
    run('build-packs');
    expect(snapshot()).toEqual(snapshot('elsewhere'));
  });

  it('a new recording renames its pack only, and the old one goes', () => {
    recordClips();
    run('build-packs');
    const before = index().packs.map((p) => p.file);
    write('out/keep-me.txt', 'not a pack');
    const clips = JSON.parse(fs.readFileSync(at('audio/clips.json'), 'utf8')).clips as Record<string, Clip>;
    const [id, c] = Object.entries(clips).find(([, x]) => x.text === 'Sounds good.')!;
    write(`audio/en/${id}.mp3`, 'x'.repeat(c.bytes));
    run('build-packs');
    const after = index().packs.map((p) => p.file);
    expect(after.slice(0, 3)).toEqual(before.slice(0, 3));
    expect(after[3]).not.toBe(before[3]);
    expect(fs.readdirSync(at('out')).sort()).toEqual([...after, 'index.json', 'keep-me.txt'].sort());
  });

  it('leaves out lines that have no clip yet, and counts them and clips nobody uses any more', () => {
    const clips = recordClips((l) => l.text === 'Fair enough.');
    const gone = lineKey('en', 'An old line.', 'm1');
    write(`audio/en/${gone}.mp3`, 'old');
    save({ ...clips, [gone]: { lang: 'en', voice: 'm1', text: 'An old line.', ms: 500, bytes: 3 } });
    const r = run('build-packs');
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/audio: 1 clips in 1 packs .*; 9 lines have no clip in their voice \(.*\); 1 recorded clips are not used any more/);
    expect(Object.keys(index().keys)).toEqual([lineKey('en', 'Fair enough')]);
  });

  it('a text whose usual voice has changed keeps its older recording until the new one is there', () => {
    const plain = lineKey('en', 'Sounds good.');
    const before = usualVoice('en', 'Sounds good.');
    recordClips();
    run('build-packs');
    expect(heard(index(), plain)).toBe(`${before}|Sounds good.|1`);
    // a new dialogue in which only the other voice says it: that is its usual one from now on
    const other = before === 'f1' ? 'm1' : 'f1';
    write(
      'content/en/units/en-c03.json',
      JSON.stringify(
        unit('en-c03', 'en', [], [
          { id: 'en-c03-d1', title: 'T', setting: 'S', speakers: { a: { name: 'A', gender: other === 'f1' ? 'f' : 'm' } }, lines: [{ speaker: 'a', text: 'Sounds good.', translation: '' }], questions: [] },
        ]),
      ),
    );
    const r = run('build-packs');
    expect(r.code).toBe(0);
    expect(r.out).toContain('1 lines have no clip in their voice');
    expect(r.out).not.toContain('not used any more');
    expect(heard(index(), plain)).toBe(`${before}|Sounds good.|1`);
    expect(index().keys[lineKey('en', 'Sounds good.', other)]).toBeUndefined();
    // recorded: the new one takes its place
    recordClips();
    run('build-packs');
    expect(heard(index(), plain)).toBe(`${other}|Sounds good.|1`);
  });

  it('makes no pack without a clip: the only line of a file is heard in the other voice, from the pack of another file', () => {
    const say = (id: string, gender: 'f' | 'm') =>
      unit(id, 'en', [], [{ id: `${id}-d1`, title: 'T', setting: 'S', speakers: { a: { name: 'A', gender } }, lines: [{ speaker: 'a', text: 'Hello there.', translation: '' }], questions: [] }]);
    write('content/en/units/en-c02.json', JSON.stringify(say('en-c02', 'f')));
    write('content/en/units/en-c03.json', JSON.stringify(say('en-c03', 'm')));
    recordClips((l) => l.text !== 'Hello there.' || l.voice === 'm1');
    expect(run('build-packs').code).toBe(0);
    const i = index();
    expect(heard(i, lineKey('en', 'Hello there.'))).toBe('m1|Hello there.|1');
    expect(i.packs.map((p) => p.id)).not.toContain('en-c02');
    expect(i.packs.every((p) => p.clips > 0 && p.bytes > 0)).toBe(true);
  });

  describe('stops, says why and leaves the old packs alone when a clip does not match clips.json', () => {
    const idOf = (clips: Record<string, Clip>, text: string) => Object.keys(clips).find((k) => clips[k].text === text)!;
    it.each<[string, (clips: Record<string, Clip>) => void, RegExp]>([
      ['no such file', (c) => fs.rmSync(at(`audio/en/${idOf(c, 'Sounds good.')}.mp3`)), /listed in clips\.json, but there is no such file \("Sounds good\."\)/],
      ['another size', (c) => write(`audio/en/${idOf(c, 'Sounds good.')}.mp3`, 'cut off'), /7 bytes, but clips\.json says 40/],
      ['another text under its key', (c) => save({ ...c, [idOf(c, 'Sounds good.')]: { ...c[idOf(c, 'Sounds good.')], text: 'Sounds bad.' } }), /says "Sounds bad\." \(en, .1\), which has another key/],
      ['another voice under its key', (c) => save({ ...c, [idOf(c, 'Sounds good.')]: { ...c[idOf(c, 'Sounds good.')], voice: 'f2' } }), /has another key/],
      ['no length', (c) => save({ ...c, [idOf(c, 'Sounds good.')]: { ...c[idOf(c, 'Sounds good.')], ms: 0 } }), /no length \(ms\)/],
      ['another format', (c) => save(c, { version: 2 }), /expected \{ "version": 1/],
    ])('%s', (_, breakIt, message) => {
      const clips = recordClips();
      run('build-packs');
      const before = snapshot();
      breakIt(clips);
      const r = run('build-packs');
      expect(r.code).toBe(1);
      expect(r.err).toMatch(message);
      expect(r.err).not.toContain('    at '); // a message, not a stack trace
      expect(snapshot()).toEqual(before);
    });
  });
});
