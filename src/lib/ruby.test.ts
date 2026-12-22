import { describe, expect, it } from 'vitest';
import { kanaReading, plain, segments } from './ruby';
import { similarity } from './speech';

describe('ruby', () => {
  it('splits, strips and reads', () => {
    const t = '{水|みず}を{一|ひと}つください。';
    expect(plain(t)).toBe('水を一つください。');
    expect(kanaReading(t)).toBe('みずをひとつください。');
    expect(segments(t)).toEqual([
      { base: '水', rt: 'みず' },
      { base: 'を' },
      { base: '一', rt: 'ひと' },
      { base: 'つください。' },
    ]);
  });
});

describe('speech similarity', () => {
  it('matches kana recognition against kanji targets and ignores punctuation/case', () => {
    expect(similarity(['みずをください'], '{水|みず}をください。', 'ja')).toBe(1);
    expect(similarity(['水をください'], '{水|みず}をください。', 'ja')).toBe(1);
    expect(similarity(['fair enough'], 'Fair enough.', 'en')).toBe(1);
    expect(similarity(['fair enuf'], 'Fair enough.', 'en')).toBeGreaterThan(0.6);
  });
});
