import { describe, expect, it } from 'vitest';
import { hasJa, splitBold, splitJa } from './richText';

describe('splitBold', () => {
  it('splits **bold** runs', () => {
    expect(splitBold('명사 뒤에 **を**를 붙여요')).toEqual([
      { text: '명사 뒤에 ', bold: false },
      { text: 'を', bold: true },
      { text: '를 붙여요', bold: false },
    ]);
    expect(splitBold('**A**')).toEqual([{ text: 'A', bold: true }]);
  });

  it('keeps an unmatched marker as text', () => {
    expect(splitBold('a ** b')).toEqual([{ text: 'a ** b', bold: false }]);
    expect(splitBold('**x** y **z')).toEqual([
      { text: 'x', bold: true },
      { text: ' y **z', bold: false },
    ]);
  });
});

describe('splitJa', () => {
  it('marks Japanese runs inside Korean text, ruby markup included', () => {
    expect(splitJa('「〜をください」나 {水|みず}를 써요')).toEqual([
      { text: '「〜をください」', ja: true },
      { text: '나 ', ja: false },
      { text: '{水|みず}', ja: true },
      { text: '를 써요', ja: false },
    ]);
    expect(splitJa('きん(金, 금) ↔ ぎん')).toEqual([
      { text: 'きん', ja: true },
      { text: '(', ja: false },
      { text: '金', ja: true },
      { text: ', 금) ↔ ', ja: false },
      { text: 'ぎん', ja: true },
    ]);
  });

  it('keeps a "·"-joined list of kana in one run', () => {
    expect(splitJa('가타카나 ア·カ·サ행 · 장음')).toEqual([
      { text: '가타카나 ', ja: false },
      { text: 'ア·カ·サ', ja: true },
      { text: '행 · 장음', ja: false },
    ]);
  });

  it('leaves Korean and English alone', () => {
    expect(splitJa('영어 make a decision')).toEqual([{ text: '영어 make a decision', ja: false }]);
    expect(hasJa('コーヒー 주세요')).toBe(true);
    expect(hasJa('커피 주세요')).toBe(false);
  });
});
