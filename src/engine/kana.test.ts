import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { KanaContent } from '../types/content';
import {
  kanaPartCount,
  kanaPartKey,
  kanaPartRuns,
  kanaPartTitle,
  kanaProgressKey,
  kanaSound,
  nextKanaPart,
  silentKana,
  soundsSame,
  splitKanaParts,
} from './kana';
import { kanaLessonChars } from './build';

const kana = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/content/ja/kana.json'), 'utf8')) as KanaContent;
const char = (c: string, script?: 'hiragana' | 'katakana') => {
  const k = kana.chars.find((x) => x.char === c && (!script || x.script === script));
  if (!k) throw new Error(`no kana ${c}`);
  return { text: k.char, koPron: k.koPron, romaji: k.romaji };
};

describe('kana sounds', () => {
  it('knows which kana make no sound on their own', () => {
    for (const c of ['っ', 'ッ', 'ー', ' ッ ']) expect(silentKana(c)).toBe(true);
    for (const c of ['つ', 'ツ', 'あ', 'きって', '']) expect(silentKana(c)).toBe(false);
  });

  it('folds spellings that sound the same', () => {
    expect(kanaSound('を')).toBe(kanaSound('お'));
    expect(kanaSound('ぢ')).toBe(kanaSound('じ'));
    expect(kanaSound('づ')).toBe(kanaSound('ず'));
    expect(kanaSound('えい')).toBe(kanaSound('ええ'));
    expect(kanaSound('おう')).toBe(kanaSound('おお'));
    expect(kanaSound('ヲ')).toBe(kanaSound('オ'));
    expect(kanaSound('ヂ')).toBe(kanaSound('ジ'));
    expect(kanaSound('ヅ')).toBe(kanaSound('ズ'));
    expect(kanaSound('ヘ')).toBe(kanaSound('へ'));
    expect(kanaSound('せんせい')).toBe(kanaSound('センセー'));
    expect(kanaSound('こうえん')).toBe(kanaSound('こおえん'));
    expect(kanaSound('{花|はな}')).toBe('はな');
    // different sounds stay apart: length, small kana, voicing
    expect(kanaSound('え')).not.toBe(kanaSound('えい'));
    expect(kanaSound('あ')).not.toBe(kanaSound('ああ'));
    expect(kanaSound('びょういん')).not.toBe(kanaSound('びよういん'));
    expect(kanaSound('きて')).not.toBe(kanaSound('きって'));
    expect(kanaSound('ビル')).not.toBe(kanaSound('ビール'));
  });

  it('treats kana with the same sound, 한글 발음 or romaji as the same answer', () => {
    const pairs: [string, string, ('hiragana' | 'katakana')?][] = [
      ['お', 'を'], ['じ', 'ぢ'], ['ず', 'づ'], ['えい', 'ええ'], ['おう', 'おお'],
      ['オ', 'ヲ', 'katakana'], ['ジ', 'ヂ', 'katakana'], ['ズ', 'ヅ', 'katakana'],
    ];
    for (const [a, b, script] of pairs) expect(soundsSame(char(a, script), char(b, script)), `${a}/${b}`).toBe(true);
    expect(soundsSame(char('え'), char('えい'))).toBe(false);
    expect(soundsSame(char('あ'), char('ああ'))).toBe(false);
    expect(soundsSame(char('つ'), char('す'))).toBe(false);
    expect(soundsSame({ text: 'はし', koPron: '하시' }, { text: 'はじ', koPron: '하지' })).toBe(false);
    expect(soundsSame({ text: '{橋|はし}', reading: 'はし' }, { text: '{箸|はし}', reading: 'はし' })).toBe(true);
  });

  it('finds every same-sounding pair of the bundled kana (and nothing else)', () => {
    const same: string[] = [];
    for (const [i, a] of kana.chars.entries())
      for (const b of kana.chars.slice(i + 1))
        if (a.script === b.script && !silentKana(a.char) && !silentKana(b.char) && soundsSame({ text: a.char, koPron: a.koPron, romaji: a.romaji }, { text: b.char, koPron: b.koPron, romaji: b.romaji }))
          same.push(`${a.char}/${b.char}`);
    expect(same.sort()).toEqual(['えい/ええ', 'おう/おお', 'お/を', 'じ/ぢ', 'ず/づ', 'オ/ヲ', 'ジ/ヂ', 'ズ/ヅ'].sort());
  });
});

describe('kana lesson parts', () => {
  it('plays a short lesson in one go and a long one in parts of 3-6', () => {
    expect(kanaPartCount(0)).toBe(1);
    expect(kanaPartCount(7)).toBe(1);
    expect(kanaPartCount(10)).toBe(2);
    expect(kanaPartCount(21)).toBe(4);
    expect(kanaPartCount(33)).toBe(6);
    const sizes = (id: string) => {
      const lesson = kana.lessons.find((l) => l.id === id)!;
      return splitKanaParts(kanaLessonChars(kana, lesson).chars).map((p) => p.length);
    };
    expect(sizes('kana-h01')).toEqual([5]);
    expect(sizes('kana-h16')).toEqual([7]);
    expect(sizes('kana-k08')).toEqual([0]);
    expect(sizes('kana-h11')).toEqual([5, 5]);
    expect(sizes('kana-h13')).toEqual([6, 6, 6, 3]);
    expect(sizes('kana-k04')).toEqual([5, 5, 5, 5, 5]);
    expect(sizes('kana-k05')).toEqual([6, 6, 6, 6, 6, 3]);
    for (const l of kana.lessons) {
      const { chars } = kanaLessonChars(kana, l);
      const parts = splitKanaParts(chars);
      expect(parts.flat(), l.id).toEqual(chars); // every character once, in order
      expect(parts).toHaveLength(kanaPartCount(chars.length));
      if (parts.length > 1) for (const p of parts) expect(p.length, l.id).toBeGreaterThanOrEqual(3);
      for (const p of parts) expect(p.length, l.id).toBeLessThanOrEqual(chars.length <= 7 ? 7 : 6);
    }
  });

  it('cuts between rows wherever it can', () => {
    const h13 = splitKanaParts(kanaLessonChars(kana, kana.lessons.find((l) => l.id === 'kana-h13')!).chars);
    expect(h13.map((p) => p.map((c) => c.char).join(''))).toEqual(['きゃきゅきょしゃしゅしょ', 'ちゃちゅちょにゃにゅにょ', 'ひゃひゅひょみゃみゅみょ', 'りゃりゅりょ']);
    const k01 = splitKanaParts(kanaLessonChars(kana, kana.lessons.find((l) => l.id === 'kana-k01')!).chars);
    expect(k01.map((p) => p.map((c) => c.char).join(''))).toEqual(['アイウエオ', 'カキクケコ', 'サシスセソー']);
  });

  it('records finished parts and continues where the learner stopped', () => {
    expect(kanaPartKey('kana-h13', 2)).toBe('kana-h13#2');
    expect(kanaProgressKey('kana-h13', { index: 1, count: 4 })).toBe('kana-h13#1');
    expect(kanaProgressKey('kana-h13', { index: 4, count: 4 })).toBe('kana-h13'); // the last part completes the lesson
    expect(kanaProgressKey('kana-h01')).toBe('kana-h01');
    expect(kanaProgressKey('kana-h01', { index: 1, count: 1 })).toBe('kana-h01');

    expect(nextKanaPart({}, 'kana-h13', 4)).toBe(1);
    expect(nextKanaPart({ 'kana-h13#1': 1 }, 'kana-h13', 4)).toBe(2);
    expect(nextKanaPart({ 'kana-h13#1': 2, 'kana-h13#2': 1 }, 'kana-h13', 4)).toBe(3);
    // done: a replay cycles through the parts
    const done = { 'kana-h13#1': 1, 'kana-h13#2': 1, 'kana-h13#3': 1, 'kana-h13': 1 };
    expect(nextKanaPart(done, 'kana-h13', 4)).toBe(1);
    expect(nextKanaPart({ ...done, 'kana-h13#1': 2 }, 'kana-h13', 4)).toBe(2);
    // a record from before lessons were split (the whole lesson once) stays valid: done, replays from part 1
    expect(kanaPartRuns({ 'kana-h13': 1 }, 'kana-h13', 4)).toEqual([0, 0, 0, 1]);
    expect(nextKanaPart({ 'kana-h13': 1 }, 'kana-h13', 4)).toBe(1);
    expect(nextKanaPart({ 'kana-h01': 3 }, 'kana-h01', 1)).toBe(1);
  });

  it('titles a part "(n/m)"', () => {
    expect(kanaPartTitle('요음 ①', 2, 4)).toBe('요음 ① (2/4)');
    expect(kanaPartTitle('あ행', 1, 1)).toBe('あ행');
  });
});
