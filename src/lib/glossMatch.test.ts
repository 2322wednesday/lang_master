import { describe, expect, it } from 'vitest';
import type { GlossEntry } from '../types/content';
import { glossParts, placeGlosses, tokenize } from './glossMatch';

const e = (text: string, ko = '뜻', base?: string): GlossEntry => (base ? { text, ko, base } : { text, ko });
const glossed = (sentence: string, entries: GlossEntry[]) =>
  placeGlosses(sentence, entries)
    .segments.filter((s) => s.entry !== undefined)
    .map((s) => `${s.entry}:${s.text}`);

describe('tokenize', () => {
  it('keeps contractions, hyphenated words and numbers whole', () => {
    expect(tokenize("Where'd the follow-up go? $2 million").filter((t) => t.word).map((t) => t.text)).toEqual([
      "Where'd",
      'the',
      'follow-up',
      'go',
      '2',
      'million',
    ]);
  });
  it('rebuilds the sentence exactly', () => {
    const s = 'Oh, nice! Is this — really — your first time?';
    expect(tokenize(s).map((t) => t.text).join('')).toBe(s);
  });
});

describe('glossParts', () => {
  it('splits at … or ...', () => {
    expect(glossParts('take … into account')).toEqual([['take'], ['into', 'account']]);
    expect(glossParts('take...into account')).toEqual([['take'], ['into', 'account']]);
    expect(glossParts('take …')).toEqual([['take'], []]);
  });
});

describe('placeGlosses', () => {
  const s = 'Ms. Alvarez has consistently exceeded expectations since joining the sales team.';
  const entries = [e('consistently'), e('exceeded', '넘어서다', 'exceed'), e('expectations'), e('since'), e('joining'), e('sales team')];

  it('places words and phrases in order and rebuilds the sentence', () => {
    const p = placeGlosses(s, entries);
    expect(p.missing).toEqual([]);
    expect(p.segments.map((x) => x.text).join('')).toBe(s);
    expect(glossed(s, entries)).toEqual(['0:consistently', '1:exceeded', '2:expectations', '3:since', '4:joining', '5:sales team']);
    expect(p.words.filter((w) => w.entry === -1).map((w) => w.text)).toEqual(['Ms', 'Alvarez', 'has', 'the']);
  });

  it('places a phrase interrupted by other words, and the words inside the gap', () => {
    const t = 'We need to take the delay into account.';
    const list = [e('need to'), e('take … into account', '~을 고려하다', 'take A into account'), e('delay')];
    const p = placeGlosses(t, list);
    expect(p.missing).toEqual([]);
    expect(p.needlessGap).toEqual([]);
    expect(glossed(t, list)).toEqual(['0:need to', '1:take', '2:delay', '1:into account']);
  });

  it('reports entries out of order or overlapping', () => {
    const t = 'We need to take the delay into account.';
    expect(placeGlosses(t, [e('delay'), e('take … into account')]).missing).toEqual([1]);
    expect(placeGlosses(s, [e('sales team'), e('team')]).missing).toEqual([1]);
    expect(placeGlosses(s, [e('exceed')]).missing).toEqual([0]);
    expect(placeGlosses(t, [e('take …')]).missing).toEqual([0]);
  });

  it('ignores case, curly apostrophes and punctuation between words', () => {
    const t = 'Oh, nice! That’ll speed things up.';
    const list = [e('oh, nice'), e("That'll"), e('speed … up', '빠르게 하다', 'speed up'), e('things')];
    const p = placeGlosses(t, list);
    expect(p.missing).toEqual([]);
    expect(glossed(t, list)).toEqual(['0:Oh, nice', '1:That’ll', '2:speed', '3:things', '2:up']);
  });

  it('finds repeated words at successive places', () => {
    const t = 'I see. I see.';
    expect(glossed(t, [e('see'), e('see')])).toEqual(['0:see', '1:see']);
  });

  it('never spans the blank of a fill-in sentence and skips entries that do not fit', () => {
    const t = 'The renovation will cost ___ $2 million and take eight months.';
    const list = [e('renovation'), e('cost approximately'), e('cost'), e('million'), e('take'), e('months')];
    const p = placeGlosses(t, list);
    expect(p.missing).toEqual([1]);
    expect(glossed(t, list)).toEqual(['0:renovation', '2:cost', '3:million', '4:take', '5:months']);
    expect(placeGlosses('pick ___ up', [e('pick up')]).missing).toEqual([0]);
  });

  it('flags a gap mark between adjacent parts', () => {
    expect(placeGlosses('Please take into account the cost.', [e('take … into account')]).needlessGap).toEqual([0]);
  });

  it('keeps a gap mark that only bridges the blank (the phrase may not span it)', () => {
    const t = 'The lounge is reserved ___ for members.';
    const p = placeGlosses(t, [e('lounge'), e('is reserved … for'), e('members')]);
    expect(p.missing).toEqual([]);
    expect(p.needlessGap).toEqual([]);
    expect(glossed(t, [e('lounge'), e('is reserved … for'), e('members')])).toEqual(['0:lounge', '1:is reserved', '1:for', '2:members']);
    // without the gap mark the entry cannot cross the blank
    expect(placeGlosses(t, [e('is reserved for')]).missing).toEqual([0]);
  });

  it('survives malformed entries', () => {
    const p = placeGlosses('Hello there.', [undefined as unknown as GlossEntry, { ko: 'x' } as unknown as GlossEntry, e('there')]);
    expect(p.missing).toEqual([0, 1]);
    expect(glossed('Hello there.', [e('there')])).toEqual(['0:there']);
  });
});
