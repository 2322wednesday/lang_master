// Tap-to-gloss index: what lib/content.ts registers when an EN unit or deck set loads.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GlossEntry } from '../types/content';
import { clearGlosses, clozeEntries, glossesFor, registerGlosses, subscribeGlosses } from './gloss';
import { loadDeck, loadUnit } from './content';

afterEach(() => clearGlosses());

const S = 'Sales exceeded our forecast this quarter.';
const E: GlossEntry[] = [
  { text: 'Sales', ko: '매출' },
  { text: 'exceeded', ko: '넘어섰다', base: 'exceed' },
  { text: 'forecast', ko: '예측' },
  { text: 'this quarter', ko: '이번 분기' },
];

describe('gloss index', () => {
  it('looks sentences up by their exact text', () => {
    registerGlosses({ [S]: E });
    expect(glossesFor(S)).toBe(E);
    expect(glossesFor(S.toLowerCase())).toBeUndefined();
    expect(glossesFor('')).toBeUndefined();
    expect(glossesFor(undefined)).toBeUndefined();
  });

  it('skips empty and malformed maps and entries', () => {
    registerGlosses(undefined);
    registerGlosses(null);
    registerGlosses([] as unknown as Record<string, GlossEntry[]>);
    registerGlosses({ 'No entries.': [], 'Not a list.': 'x' as unknown as GlossEntry[] });
    expect(glossesFor('No entries.')).toBeUndefined();
    expect(glossesFor('Not a list.')).toBeUndefined();
  });

  it('tells subscribers when new sentences arrive (content loads lazily)', () => {
    const seen = vi.fn();
    const off = subscribeGlosses(seen);
    registerGlosses({ [S]: E });
    expect(seen).toHaveBeenCalledTimes(1);
    registerGlosses({ [S]: E }); // nothing new
    expect(seen).toHaveBeenCalledTimes(1);
    off();
    registerGlosses({ 'Another one.': [{ text: 'Another', ko: '또 하나' }] });
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe('fill-in sentences borrow their example’s entries', () => {
  it('drop the entry of the blanked word', () => {
    const out = clozeEntries('Sales ___ our forecast this quarter.', S, E);
    expect(out.map((e) => e.text)).toEqual(['Sales', 'forecast', 'this quarter']);
  });

  it('drop a whole phrase when the blank cuts into it', () => {
    const key = 'Let me take your schedule into account.';
    const entries: GlossEntry[] = [
      { text: 'take … into account', ko: '~을 고려하다', base: 'take sth into account' },
      { text: 'schedule', ko: '일정' },
    ];
    expect(clozeEntries('Let me ___ your schedule into account.', key, entries).map((e) => e.text)).toEqual(['schedule']);
  });

  it('keep every entry when the sentence is the example itself or not cut from it', () => {
    expect(clozeEntries(S, S, E)).toBe(E);
    expect(clozeEntries('Costs ___ the budget.', S, E)).toBe(E);
    expect(clozeEntries('No blank here.', S, E)).toBe(E);
  });
});

describe('content loading', () => {
  it('registers the glosses of every EN unit and deck set it loads', async () => {
    const unit = await loadUnit('en-c01');
    const deck = await loadDeck('en-t01');
    for (const file of [unit, deck])
      for (const [sentence, entries] of Object.entries(file.glosses ?? {})) if (entries.length) expect(glossesFor(sentence), sentence).toBe(entries);
  });
});
