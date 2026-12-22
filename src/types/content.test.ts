// scripts/validate-content.mjs on a staging tree (CONTENT_DIR): the optional Korean exercise
// `instruction` and kana lesson `notes` of the content model.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCRIPT = path.resolve(process.cwd(), 'scripts/validate-content.mjs');
let dir = '';

function write(rel: string, data: unknown) {
  const f = path.join(dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(data));
}

function validate(): { code: number | null; out: string } {
  const r = spawnSync(process.execPath, [SCRIPT], { env: { ...process.env, CONTENT_DIR: dir }, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}

const items = Array.from({ length: 10 }, (_, i) => ({
  id: `en-t99-w${String(i + 1).padStart(2, '0')}`,
  lang: 'en',
  kind: 'word',
  text: `word${i + 1}`,
  meaning: `뜻${i + 1}`,
  examples: [{ text: `Example ${i + 1}.`, translation: `예문 ${i + 1}.` }],
}));
const fill = (id: string, instruction?: unknown) => ({
  id,
  type: 'fill',
  sentence: 'I ___ it.',
  choices: ['like', 'liked'],
  answer: 0,
  ...(instruction === undefined ? {} : { instruction }),
});

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-content-'));
});
afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('validate-content', () => {
  it('accepts a Korean exercise instruction and kana notes with bold', () => {
    write('en/deck/en-t99.json', { id: 'en-t99', title: '테스트', theme: 'Test', items, exercises: [fill('en-t99-x01', '시제에 맞는 **동사**를 고르세요'), fill('en-t99-x02')] });
    write('ja/kana.json', {
      chars: [{ char: 'あ', romaji: 'a', koPron: '아', row: 'あ행', script: 'hiragana', group: 'basic' }],
      lessons: [{ id: 'kana-h01', script: 'hiragana', title: 'あ', chars: ['あ'], words: [], notes: '**あ**는 입을 크게 벌려요.' }],
      pitfalls: [],
    });
    const r = validate();
    expect(r.out).toContain('0 error(s), 0 warning(s)');
    expect(r.code).toBe(0);
  });

  it('rejects an empty, multi-line or unbalanced instruction and warns about a non-Korean one', () => {
    write('en/deck/en-t99.json', {
      id: 'en-t99',
      title: '테스트',
      theme: 'Test',
      items,
      exercises: [fill('en-t99-x01', ''), fill('en-t99-x02', 5), fill('en-t99-x03', '한 줄\n두 줄'), fill('en-t99-x04', 'Choose the best word'), fill('en-t99-x05', '**굵게 고르세요')],
    });
    write('ja/kana.json', {
      chars: [{ char: 'あ', romaji: 'a', koPron: '아', row: 'あ행', script: 'hiragana', group: 'basic' }],
      lessons: [{ id: 'kana-h01', script: 'hiragana', title: 'あ', chars: ['あ'], words: [], notes: '' }],
      pitfalls: [],
    });
    const r = validate();
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/exercises\[0\]: instruction must be a non-empty string/);
    expect(r.out).toMatch(/exercises\[1\]: instruction must be a non-empty string/);
    expect(r.out).toMatch(/exercises\[2\]: instruction must be one line/);
    expect(r.out).toMatch(/WARN .*exercises\[3\]: instruction should be Korean/);
    expect(r.out).toMatch(/exercises\[4\]: unbalanced \*\* in instruction/);
    expect(r.out).toMatch(/kana-h01\): notes must be a non-empty string/);
  });
});

describe('package scripts', () => {
  it('rebuilds the manifest before every build', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts.prebuild).toBe('node scripts/build-manifest.mjs');
  });
});
