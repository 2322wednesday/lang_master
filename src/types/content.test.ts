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
  sentence: 'We ___ the plan.',
  choices: ['like', 'liked'],
  answer: 0,
  choicesKo: ['(동) 좋아하다', '(동·과거형) 좋아했다'],
  ...(instruction === undefined ? {} : { instruction }),
});
/** tap-to-gloss entries for every English sentence of the en-t99 fixture */
const glosses: Record<string, { text: string; ko: string; base?: string }[]> = {
  ...Object.fromEntries(items.map((_, i) => [`Example ${i + 1}.`, [{ text: 'Example', ko: '예시' }]])),
  'We ___ the plan.': [{ text: 'plan', ko: '계획' }],
};

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-content-'));
});
afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('validate-content', () => {
  it('accepts a Korean exercise instruction and kana notes with bold', () => {
    write('en/deck/en-t99.json', { id: 'en-t99', title: '테스트', theme: 'Test', items, exercises: [fill('en-t99-x01', '시제에 맞는 **동사**를 고르세요'), fill('en-t99-x02')], glosses });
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
      glosses,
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

  it('requires glosses for every English sentence and Korean meanings for English choices', () => {
    fs.rmSync(path.join(dir, 'ja'), { recursive: true, force: true });
    const ex = [{ ...fill('en-t99-x01'), choicesKo: undefined }, { ...fill('en-t99-x02'), choicesKo: ['좋아하다'] }];
    write('en/deck/en-t99.json', {
      id: 'en-t99',
      title: '테스트',
      theme: 'Test',
      items,
      exercises: ex,
      glosses: {
        ...glosses,
        'Example 1.': [{ text: 'Sample', ko: '견본' }],
        'Example 2.': [{ text: 'Example', ko: 'example' }],
        'Example 3.': [],
        'Not a sentence here.': [{ text: 'sentence', ko: '문장' }],
        'We ___ the plan.': undefined,
      },
    });
    const r = validate();
    expect(r.code).toBe(1);
    expect(r.out).toContain('en-t99.exercises[0]: English choices need choicesKo');
    expect(r.out).toContain('en-t99.exercises[1]: choicesKo must have one entry per choice (2)');
    expect(r.out).toContain('"Sample": does not fit the sentence');
    expect(r.out).toContain('"Example": ko must be Korean');
    expect(r.out).toContain('not a sentence of this file');
    expect(r.out).toContain('no glosses for en-t99-x01 sentence: "We ___ the plan."');
    expect(r.out).toMatch(/glosses\["Example 3\."\]: no entries/);
    expect(r.out).toMatch(/glosses\["Example 1\."\]: words without a gloss: Example/);
  });

  it('reports a null exercise instead of crashing, and wants glosses for an English prompt', () => {
    fs.rmSync(path.join(dir, 'ja'), { recursive: true, force: true });
    const mcq = { id: 'en-t99-x02', type: 'mcq', prompt: 'Sales rose, but costs rose faster. What happened to the margin?', choices: ['It shrank.', 'It grew.'], answer: 0, choicesKo: ['줄었다.', '늘었다.'] };
    const koMcq = { ...mcq, id: 'en-t99-x03', prompt: '이익률은 어떻게 됐나요?' };
    write('en/deck/en-t99.json', { id: 'en-t99', title: '테스트', theme: 'Test', items, exercises: [fill('en-t99-x01'), null, mcq, koMcq], glosses });
    let r = validate();
    expect(r.out).not.toMatch(/TypeError|at file:/);
    expect(r.out).toMatch(/exercises\[1\]: missing id/);
    expect(r.out).toMatch(/exercises\[1\]: exercise must be an object/);
    expect(r.out).toContain('no glosses for en-t99-x02 prompt: "Sales rose, but costs rose faster. What happened');
    expect(r.out).not.toContain('en-t99-x03 prompt'); // a Korean prompt is never glossed
    expect(r.out).toMatch(/checked \d+ file\(s\): 3 error\(s\)/);
    expect(r.code).toBe(1);

    write('en/deck/en-t99.json', {
      id: 'en-t99',
      title: '테스트',
      theme: 'Test',
      items,
      exercises: [fill('en-t99-x01'), mcq],
      glosses: { ...glosses, [mcq.prompt]: [{ text: 'Sales', ko: '매출' }, { text: 'rose', ko: '오르다', base: 'rise' }, { text: 'costs', ko: '비용', base: 'cost' }, { text: 'rose faster', ko: '더 빨리 오르다' }, { text: 'happened to', ko: '(~이) 어떻게 되다', base: 'happen to' }, { text: 'margin', ko: '이익률' }] },
    });
    r = validate();
    expect(r.out).toContain('0 error(s), 0 warning(s)');
    expect(r.code).toBe(0);
  });

  it('asks who speaks when a listening exercise has several lines', () => {
    fs.rmSync(path.join(dir, 'ja'), { recursive: true, force: true });
    const listen = (n: number, audio: string[], voices?: unknown) => ({
      ...{ id: `en-t99-x0${n}`, type: 'listen', audio, question: '무엇에 대한 말인가요?', choices: ['계획', '날씨'], answer: 0 },
      ...(voices === undefined ? {} : { voices }),
    });
    const two = ['Example 1.', 'Example 2.'];
    const deck = (exercises: unknown[]) => write('en/deck/en-t99.json', { id: 'en-t99', title: '테스트', theme: 'Test', items, exercises: [fill('en-t99-x01'), ...exercises], glosses });
    deck([listen(2, two, ['m', 'f']), listen(3, two, ['m', 'm']), listen(4, ['Example 3.']), listen(5, two)]);
    let r = validate();
    expect(r.out.match(/WARN.*/g)).toEqual([expect.stringContaining('en-t99.exercises[4]: 2 audio lines without voices')]);
    expect(r.code).toBe(0);

    deck([listen(2, two, ['m']), listen(3, two, ['m', 'x']), listen(4, two, 'mf')]);
    r = validate();
    for (const i of [1, 2, 3]) expect(r.out).toContain(`en-t99.exercises[${i}]: voices must have "f" or "m" for each audio line`);
    expect(r.code).toBe(1);
  });

  it('checks the Korean lines of pitfall pairs and warns about "!," separators', () => {
    const avoid = (rightKo?: unknown, wrongKo?: unknown) => [{ wrong: 'I word1 it.', right: 'I word1ed it.', why: '과거형', ...(rightKo === undefined ? {} : { rightKo }), ...(wrongKo === undefined ? {} : { wrongKo }) }];
    const ex = [{ ...fill('en-t99-x01'), choicesKo: ['좋아하다!, 즐기다!', '좋아했다'] }];
    const withAvoid = (a: unknown[]) => [{ ...items[0], avoid: a }, ...items.slice(1)];
    write('en/deck/en-t99.json', { id: 'en-t99', title: '테스트', theme: 'Test', items: withAvoid(avoid('그걸 했어요.', 'wrong')), exercises: ex, glosses: { ...glosses, 'Example 2.': [{ text: 'Example', ko: '예?, 보기?' }] } });
    let r = validate();
    expect(r.code).toBe(1);
    expect(r.out).toContain('en-t99.items[0]: avoid wrongKo must be Korean');
    expect(r.out).not.toContain('avoid rightKo');
    expect(r.out).toMatch(/WARN .*choicesKo\[0\] "좋아하다!, 즐기다!": separate alternatives with " \/ "/);
    expect(r.out).toMatch(/WARN .*glosses\["Example 2\."\]\[0\] "Example": ko "예\?, 보기\?": separate alternatives/);

    write('en/deck/en-t99.json', { id: 'en-t99', title: '테스트', theme: 'Test', items: withAvoid(avoid('그걸 했어요.', '그걸 해요 (시제가 틀린 문장)')), exercises: [fill('en-t99-x01')], glosses });
    r = validate();
    expect(r.out).toContain('0 error(s), 0 warning(s)');
  });

  it('requires both Korean lines on every EN pitfall pair', () => {
    fs.rmSync(path.join(dir, 'ja'), { recursive: true, force: true });
    const pair = { wrong: 'I word1 it.', right: 'I word1ed it.', why: '과거형' };
    const lines = { wrongKo: '그걸 해요. (문법 오류: 시제)', rightKo: '그걸 했어요.' };
    write('en/deck/en-t99.json', {
      id: 'en-t99',
      title: '테스트',
      theme: 'Test',
      items: [
        // no lines / a blank rightKo / both lines
        { ...items[0], avoid: [pair, { ...pair, wrongKo: lines.wrongKo, rightKo: '  ' }, { ...pair, ...lines }] },
        // both given: the length and separator warnings still apply
        { ...items[1], avoid: [{ ...pair, wrongKo: `${'아주 '.repeat(20)}길어요`, rightKo: '했어!, 끝냈어!' }] },
        { ...items[2], avoid: 'I word3 it.' },
        ...items.slice(3),
      ],
      exercises: [fill('en-t99-x01')],
      glosses,
    });
    const r = validate();
    expect(r.out).not.toMatch(/TypeError|at file:/);
    expect(r.code).toBe(1);
    expect(r.out).toContain('en-t99.items[0]: avoid[0] needs rightKo (the Korean line under its natural sentence)');
    expect(r.out).toContain('en-t99.items[0]: avoid[0] needs wrongKo (the Korean line under its wrong sentence)');
    expect(r.out).toContain('en-t99.items[0]: avoid[1] needs rightKo');
    expect(r.out).not.toContain('avoid[1] needs wrongKo');
    expect(r.out).not.toContain('avoid[2]');
    expect(r.out).toMatch(/WARN .*en-t99\.items\[1\]: avoid wrongKo is long \(63 chars\)/);
    expect(r.out).toMatch(/WARN .*en-t99\.items\[1\]: avoid rightKo "했어!, 끝냈어!": separate alternatives with " \/ "/);
    expect(r.out).toContain('en-t99.items[2]: avoid must be an array');
    expect(r.out).toMatch(/checked \d+ file\(s\): 4 error\(s\), 2 warning\(s\)/);
  });
});

describe('package scripts', () => {
  const { scripts } = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as { scripts: Record<string, string> };

  it('rebuilds the manifest and the voice packs before every build', () => {
    expect(scripts.prebuild.split(' && ')).toEqual(['node scripts/build-manifest.mjs', 'node scripts/audio/build-packs.mjs']);
  });

  it('has the voice packs in the dev server too', () => {
    expect(scripts.predev).toBe('node scripts/audio/build-packs.mjs');
  });
});
