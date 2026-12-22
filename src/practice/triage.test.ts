import { describe, expect, it } from 'vitest';
import { initTriage, triageDone, triageReducer as r, type TriageState } from './triage';

const opts = { type: 'know' as const, options: ['a', 'b', 'c', 'd'], answer: 2 };

describe('deck triage flow', () => {
  it('counts a word as known only after a correct meaning check', () => {
    let s: TriageState = initTriage(['w1', 'w2', 'w3']);
    s = r(s, opts);
    expect(s.phase).toBe('check');
    s = r(s, { type: 'pick', choice: 2 });
    s = r(s, { type: 'pick', choice: 0 }); // second pick ignored
    expect(s.picked).toBe(2);
    s = r(s, { type: 'next' });
    expect(s.known).toEqual(['w1']);
    // wrong pick → stays new
    s = r(r(r(s, opts), { type: 'pick', choice: 1 }), { type: 'next' });
    expect(s.known).toEqual(['w1']);
    s = r(s, { type: 'dontKnow' });
    expect(triageDone(s)).toBe(true);
    expect(s.history.map((h) => h.known)).toEqual([true, false, false]);
  });

  it('"잘 모르겠어요" and one-word sets', () => {
    let s = r(initTriage(['w1', 'w2']), opts);
    s = r(s, { type: 'unsure' });
    expect(s.known).toEqual([]);
    expect(s.index).toBe(1);
    s = r(s, { type: 'know', options: ['only'], answer: 0 });
    expect(s.known).toEqual(['w2']);
    expect(triageDone(s)).toBe(true);
  });

  it('ignores actions in the wrong phase', () => {
    const s = initTriage(['w1']);
    expect(r(s, { type: 'next' })).toBe(s);
    expect(r(s, { type: 'pick', choice: 0 })).toBe(s);
    expect(r(s, { type: 'unsure' })).toBe(s);
    expect(r(s, { type: 'undo' })).toBe(s);
  });

  it('undo steps back one decision (and out of an open check)', () => {
    let s = initTriage(['w1', 'w2']);
    s = r(r(r(s, opts), { type: 'pick', choice: 2 }), { type: 'next' });
    s = r(s, opts);
    s = r(s, { type: 'undo' });
    expect(s.phase).toBe('ask');
    expect(s.index).toBe(1);
    s = r(s, { type: 'undo' });
    expect(s.index).toBe(0);
    expect(s.known).toEqual([]);
    expect(s.history).toEqual([]);
  });
});
