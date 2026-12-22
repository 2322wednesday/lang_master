import { describe, expect, it } from 'vitest';
import type { KanaChar, KanaGroup } from '../types/content';
import {
  BASIC_HIRAGANA,
  BASIC_KATAKANA,
  buildKanaGrid,
  groupOf,
  scriptOf,
  silentKana,
  toHiragana,
  toKatakana,
  vowelColumn,
  wordsWithKana,
  youonColumn,
} from './kanaGrid';

const ROMAJI: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o', か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  や: 'ya', ゆ: 'yu', よ: 'yo', わ: 'wa', を: 'wo', ん: 'n', が: 'ga', ぎ: 'gi', ぱ: 'pa', ぽ: 'po',
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo', しゃ: 'sha', しょ: 'sho', っ: '(small tsu)', ー: '-',
};

function ch(char: string, row: string, group?: KanaGroup, script: KanaChar['script'] = 'hiragana'): KanaChar {
  const h = toHiragana(char);
  return { char, script, romaji: ROMAJI[h] ?? 'x', koPron: '?', row, group: group as KanaGroup };
}

describe('kana helpers', () => {
  it('has 46 basic characters per script and converts between scripts', () => {
    expect(Array.from(BASIC_HIRAGANA)).toHaveLength(46);
    expect(Array.from(BASIC_KATAKANA)).toHaveLength(46);
    expect(toKatakana('きゃ')).toBe('キャ');
    expect(toHiragana('ヲン')).toBe('をん');
    expect(scriptOf('ア')).toBe('katakana');
    expect(scriptOf('ー')).toBe('katakana');
    expect(scriptOf('あ')).toBe('hiragana');
    expect(scriptOf('A')).toBeNull();
  });

  it('places characters by vowel column, from the character or the romaji', () => {
    expect(vowelColumn({ char: 'や', romaji: 'ya' })).toBe(0);
    expect(vowelColumn({ char: 'ゆ', romaji: 'yu' })).toBe(2);
    expect(vowelColumn({ char: 'ヨ', romaji: 'yo' })).toBe(4);
    expect(vowelColumn({ char: 'を', romaji: 'o (wo)' })).toBe(4);
    expect(vowelColumn({ char: 'ん', romaji: 'n' })).toBeNull();
    expect(vowelColumn({ char: 'ゔ', romaji: 'vu' })).toBe(2);
    expect(youonColumn({ char: 'キュ', romaji: 'kyu' })).toBe(1);
    expect(youonColumn({ char: 'ちょ', romaji: 'cho' })).toBe(2);
  });

  it('infers missing groups from the character', () => {
    expect(groupOf({ char: 'か' } as KanaChar)).toBe('basic');
    expect(groupOf({ char: 'ガ' } as KanaChar)).toBe('dakuten');
    expect(groupOf({ char: 'ぽ' } as KanaChar)).toBe('handakuten');
    expect(groupOf({ char: 'しゃ' } as KanaChar)).toBe('youon');
    expect(groupOf({ char: 'ッ' } as KanaChar)).toBe('sokuon');
    expect(groupOf({ char: 'ー' } as KanaChar)).toBe('long');
    expect(groupOf({ char: 'ファ' } as KanaChar)).toBe('extended');
    expect(groupOf({ char: 'か', group: 'extended' } as KanaChar)).toBe('extended');
  });

  it('flags characters without a sound of their own', () => {
    expect(silentKana('っ')).toBe(true);
    expect(silentKana('ー')).toBe(true);
    expect(silentKana('つ')).toBe(false);
  });
});

describe('buildKanaGrid', () => {
  const chars: KanaChar[] = [
    // content order is not chart order on purpose
    ch('わ', 'わ행', 'basic'),
    ch('を', 'わ행', 'basic'),
    ch('ん', 'わ행', 'basic'),
    ch('あ', 'あ행', 'basic'),
    ch('い', 'あ행', 'basic'),
    ch('う', 'あ행', 'basic'),
    ch('え', 'あ행', 'basic'),
    ch('お', 'あ행', 'basic'),
    ch('や', 'や행', 'basic'),
    ch('ゆ', 'や행', 'basic'),
    ch('よ', 'や행', 'basic'),
    ch('ぱ', 'ぱ행', 'handakuten'),
    ch('ぽ', 'ぱ행', 'handakuten'),
    ch('が', 'が행', 'dakuten'),
    ch('ぎ', 'が행', 'dakuten'),
    ch('しゃ', 'しゃ행', 'youon'),
    ch('しょ', 'しゃ행', 'youon'),
    ch('きゃ', 'きゃ행', 'youon'),
    ch('きゅ', 'きゃ행', 'youon'),
    ch('きょ', 'きゃ행', 'youon'),
    ch('っ', '촉음', 'sokuon'),
    ch('ア', 'ア행', 'basic', 'katakana'),
  ];
  const grid = buildKanaGrid(chars, 'hiragana');
  const rowsOf = (id: string) => grid.find((s) => s.id === id)?.rows.map((r) => r.map((c) => c?.char ?? '_').join('')) ?? [];

  it('orders sections basic → voiced → yōon → other and leaves out the other script', () => {
    expect(grid.map((s) => s.id)).toEqual(['basic', 'voiced', 'youon', 'other']);
    expect(grid.flatMap((s) => s.rows.flat()).some((c) => c?.char === 'ア')).toBe(false);
  });

  it('keeps the gaps of the や and わ rows and puts ん on its own row', () => {
    expect(rowsOf('basic')).toEqual(['あいうえお', 'や_ゆ_よ', 'わ___を', 'ん____']);
  });

  it('lays out dakuten before handakuten and yōon in three columns', () => {
    expect(rowsOf('voiced')).toEqual(['がぎ___', 'ぱ___ぽ']);
    expect(rowsOf('youon')).toEqual(['きゃきゅきょ', 'しゃ_しょ']);
    expect(grid.find((s) => s.id === 'youon')?.cols).toBe(3);
    expect(rowsOf('other')).toEqual(['っ____']);
  });

  it('builds the katakana chart from katakana only', () => {
    const k = buildKanaGrid(chars, 'katakana');
    expect(k).toHaveLength(1);
    expect(k[0].rows[0].map((c) => c?.char ?? '_').join('')).toBe('ア____');
  });

  it('returns no sections for an empty script', () => {
    expect(buildKanaGrid([], 'hiragana')).toEqual([]);
  });
});

describe('wordsWithKana', () => {
  const content = {
    lessons: [
      { id: 'kana-h01', script: 'hiragana' as const, title: 'あ행', chars: ['あ'], words: [{ text: 'あい', meaning: '사랑', koPron: '아이' }] },
      {
        id: 'kana-h02',
        script: 'hiragana' as const,
        title: 'か행',
        chars: ['か'],
        words: [
          { text: 'あか', meaning: '빨강', koPron: '아카' },
          { text: 'あい', meaning: '사랑', koPron: '아이' },
        ],
      },
    ],
  };
  it('lists words from finished lessons first, without duplicates', () => {
    expect(wordsWithKana(content, 'あ', new Set(['kana-h02'])).map((w) => w.text)).toEqual(['あか', 'あい']);
    expect(wordsWithKana(content, 'あ', new Set()).map((w) => w.text)).toEqual(['あい', 'あか']);
    expect(wordsWithKana(content, 'ん', new Set())).toEqual([]);
  });
});
