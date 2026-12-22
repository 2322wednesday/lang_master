import { describe, expect, it } from 'vitest';
import { canLog, isDue, learn, lessonGrade, logReview, relearn, retrievability, stageFormat, toRating } from './srs';
import { dayKey } from './dates';

const T = (iso: string) => Date.parse(iso);
const H = 3_600_000;

describe('FSRS-7 wrapper', () => {
  it('lesson-end Good → first review on the next study day', () => {
    const now = T('2026-12-23T07:40:00+09:00');
    const { card } = learn('ja-u01-w01', 'word', 3, now);
    expect(card.st).toBe(2);
    expect(card.due - now).toBeLessThanOrEqual(24 * H + 1000);
    expect(card.lastDay).toBe(dayKey(now));
    expect(isDue(card, now + H)).toBe(false);
    expect(isDue(card, T('2026-12-24T07:30:00+09:00'))).toBe(true);
  });

  it('Again → 10-minute step; Hard < Good; first Good without cap is longer', () => {
    const now = T('2026-12-23T07:40:00+09:00');
    const again = learn('a', 'word', 1, now).card;
    expect(again.st).toBe(1);
    expect(again.due - now).toBeLessThanOrEqual(11 * 60_000);
    expect(again.wrongAt).toBe(now);
    const uncapped = learn('b', 'word', 3, now, false).card;
    expect(uncapped.due - now).toBeGreaterThan(2 * 24 * H);
  });

  it('reviews grow intervals and log once per study day', () => {
    const d1 = T('2026-12-23T07:40:00+09:00');
    let c = learn('x', 'expr', 3, d1).card;
    const d2 = T('2026-12-24T07:40:00+09:00');
    expect(canLog(c, d2)).toBe(true);
    c = logReview('x', c, 3, d2).card;
    expect(canLog(c, d2 + H)).toBe(false);
    expect(c.due - d2).toBeGreaterThan(7 * 24 * H);
    expect(retrievability('x', c, d2 + 2 * 24 * H)).toBeGreaterThan(0.9);
  });

  it('suspends a leech at the 5th lapse and re-teaches it', () => {
    let t = T('2026-12-23T07:40:00+09:00');
    let c = learn('l', 'word', 3, t).card;
    for (let i = 0; i < 5; i++) {
      t = Math.max(t + 1000, c.due + 1000);
      c = logReview('l', c, 1, t).card;
      if (c.ss === 3) break;
      t = c.due + 60_000;
      c = logReview('l', c, 3, t).card;
    }
    expect(c.l).toBe(5);
    expect(c.ss).toBe(3);
    expect(isDue(c, t + 30 * 24 * H)).toBe(false);
    const r = relearn('l', c, 3, t + 24 * H).card;
    expect(r.ss).not.toBe(3);
    expect(r.l).toBe(5);
  });

  it('never throws when the clock moved backwards', () => {
    const t = T('2026-12-23T07:40:00+09:00');
    const c = learn('z', 'word', 3, t).card;
    expect(() => logReview('z', c, 3, t - 5 * H)).not.toThrow();
  });
});

describe('rating rules', () => {
  const t = T('2026-12-23T07:40:00+09:00');
  const young = learn('a', 'expr', 3, t).card;
  const mature = { ...young, st: 2 as const, s: 40 };
  it('maps outcomes to ratings', () => {
    expect(toRating({ format: 'recog', correct: false }, young)).toBe(1);
    expect(toRating({ format: 'recog', correct: true }, young)).toBe(3);
    expect(toRating({ format: 'recall', correct: true, nearMiss: true }, mature)).toBe(2);
    expect(toRating({ format: 'guided', correct: true, rtMs: 9000, slowMs: 6000 }, young)).toBe(2);
    expect(toRating({ format: 'speak', correct: true, selfGrade: 2 }, mature)).toBe(2);
    expect(toRating({ format: 'recog', correct: true, hardCap: true }, young)).toBe(2);
  });
  it('treats easy-format successes on mature cards as practice only', () => {
    expect(stageFormat(mature)).toBe('recall');
    expect(toRating({ format: 'recog', correct: true }, mature)).toBeNull();
    expect(toRating({ format: 'recog', correct: false }, mature)).toBe(1);
    expect(toRating({ format: 'recog', correct: true }, { ...mature, k: 'kana' })).toBe(3);
  });
  it('computes lesson-end grades', () => {
    expect(lessonGrade([{ format: 'recog', correct: true }, { format: 'guided', correct: true }], true)).toBe(3);
    expect(lessonGrade([{ format: 'recog', correct: false }, { format: 'guided', correct: true }], true)).toBe(2);
    expect(lessonGrade([{ format: 'recog', correct: false }, { format: 'guided', correct: false }], true)).toBe(1);
    expect(lessonGrade([{ format: 'recog', correct: true }], false)).toBe(1);
  });
});
