import { beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { KanaContent, UnitContent } from '../types/content';
import { initialState, useStore } from '../state/store';
import { buildKanaLesson, buildLesson, buildReview, kanaLessonParts } from './build';
import { finishSession, sessionXp } from './finish';
import { dueQueue } from './plan';
import { formatOf, isGraded, slowOf, type Outcome, type Session } from './types';
import { dayKey } from '../lib/dates';

const unit = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'docs/examples/units/ja-u00.json'), 'utf8')) as UnitContent;
const ctx = { koPron: true, speaking: false };
const T = (iso: string) => Date.parse(iso);

/** Answers every graded step; keys in `wrongKeys` are missed once, then re-drilled correctly. */
function answerAll(s: Session, wrongKeys: string[] = []): Outcome[] {
  const out: Outcome[] = [];
  for (const st of s.steps.filter(isGraded)) {
    const base = { key: st.key, itemIds: st.itemIds, given: 'x', expected: 'y', prompt: 'p', format: formatOf(st), rtMs: 2000, slowMs: slowOf(st) ?? undefined };
    const wrong = wrongKeys.includes(st.key);
    out.push({ ...base, correct: !wrong });
    if (wrong) out.push({ ...base, correct: true, redrill: true });
  }
  return out;
}

describe('finishSession', () => {
  beforeEach(() => useStore.setState({ ...initialState(), hydrated: true }));

  it('creates cards with a lesson-end rating, awards XP and logs progress', async () => {
    const now = T('2026-12-23T07:40:00+09:00');
    const s = buildLesson(unit, 'ja-u00-l1', ctx);
    const outs = answerAll(s);
    const r = await finishSession(s, outs, 180, now);
    const st = useStore.getState();
    expect(Object.keys(st.cards).sort()).toEqual(['ja-u00-w01', 'ja-u00-w02']);
    expect(st.cards['ja-u00-w01'].due - now).toBeLessThanOrEqual(86_400_000 + 1000);
    expect(r.learned).toBe(2);
    expect(r.perfect).toBe(true);
    expect(r.xp).toBe(sessionXp(s, outs, { round: false }));
    expect(r.xp).toBeGreaterThanOrEqual(15);
    expect(r.qualified).toBe(true);
    expect(st.progress.lessons['ja-u00-l1']).toBe(1);
    const day = st.stats.days[dayKey(now)];
    expect(day.done).toContain('lesson:ja');
    expect(day.qualified).toBe(true);
    expect(st.stats.streak.current).toBe(1);
    expect(r.achievements.map((a) => a.id)).toContain('first-step');
    expect(st.stats.counters.early).toBe(1);
  });

  it('reviews due cards next day, logs mistakes, completes a round', async () => {
    const d1 = T('2026-12-23T08:00:00+09:00');
    const s1 = buildLesson(unit, 'ja-u00-l1', ctx);
    await finishSession(s1, answerAll(s1), 120, d1);
    const d2 = T('2026-12-24T08:00:00+09:00');
    const ids = dueQueue(useStore.getState().cards, 'ja', d2);
    expect(ids).toHaveLength(2);
    const items = ids.map((id) => unit.items.find((i) => i.id === id)!);
    const rv = buildReview(items.map((item) => ({ item, card: useStore.getState().cards[item.id] })), { ...ctx, pool: unit.items }, { lang: 'ja', title: '복습' });
    const wrongKey = rv.steps[0].key;
    const r = await finishSession(rv, answerAll(rv, [wrongKey]), 60, d2);
    expect(r.reviewed).toBe(2);
    expect(r.accuracy).toBe(0.5);
    expect(r.qualified).toBe(true); // all due done → a round
    const st = useStore.getState();
    expect(st.mistakes.map((m) => m.key)).toContain(wrongKey);
    const failed = st.cards[rv.steps[0].itemIds[0]];
    const passed = st.cards[rv.steps[1].itemIds[0]];
    expect(failed.due).toBeLessThan(passed.due);
    expect(failed.st === 1 || failed.st === 3).toBe(true);
    expect(st.stats.streak.current).toBe(2);
    expect(st.stats.days[dayKey(d2)].rounds).toBe(1);
  });

  it('grants the both-languages bonus once a day', async () => {
    const now = T('2026-12-23T07:40:00+09:00');
    const ja = buildLesson(unit, 'ja-u00-l1', ctx);
    await finishSession(ja, answerAll(ja), 60, now);
    const enUnit: UnitContent = JSON.parse(JSON.stringify(unit).replace(/ja-u00/g, 'en-c00').replace(/"lang": "ja"/g, '"lang": "en"'));
    enUnit.lang = 'en';
    const en = buildLesson(enUnit, 'en-c00-l1', ctx);
    en.lang = 'en';
    const r = await finishSession(en, answerAll(en), 60, now + 600_000);
    expect(r.bonus).toBe(15);
    const r2 = await finishSession(en, answerAll(en), 60, now + 1_200_000);
    expect(r2.bonus).toBe(0);
  });

  it('does not count a match pair found after a mismatch as right the first time', async () => {
    const now = T('2026-12-23T07:40:00+09:00');
    const s = buildLesson(unit, 'ja-u00-l1', ctx);
    const clean = answerAll(s);
    // the same answers, but the first one was a match pair the learner mismatched once
    const mismatched = clean.map((o, i) => (i === 0 ? { ...o, hardCap: true, mismatched: true } : o));
    expect(sessionXp(s, mismatched, { round: false })).toBeLessThan(sessionXp(s, clean, { round: false }));
    const r = await finishSession(s, mismatched, 120, now);
    expect(r.perfect).toBe(false);
    expect(r.accuracy).toBeLessThan(1);
    expect(r.xp).toBe(sessionXp(s, mismatched, { round: false }));
    expect(useStore.getState().stats.counters.perfect ?? 0).toBe(0);
  });

  it('gives a deck session ended early no completion bonus and no lesson-like streak credit', async () => {
    const now = T('2026-12-23T07:40:00+09:00');
    const lesson = buildLesson(unit, 'ja-u00-l1', ctx);
    const deck: Session = { ...lesson, type: 'deck', deckSetId: 'en-t00' };
    const first = answerAll(deck).slice(0, 1);
    expect(sessionXp(deck, first, { round: false })).toBeGreaterThanOrEqual(10); // played to the end: +XP.lesson
    const partial: Session = { ...deck, partial: true };
    expect(sessionXp(partial, first, { round: false })).toBe(sessionXp(deck, first, { round: false }) - 10);
    const r = await finishSession(partial, first, 30, now);
    expect(r.qualified).toBe(false);
    const day = useStore.getState().stats.days[dayKey(now)];
    expect(day.qualified).toBeFalsy();
    expect(day.done).toContain('practice:ja');
    expect(useStore.getState().stats.streak.current).toBe(0);
  });

  it('records each part of a long kana lesson and completes the lesson with its last part', async () => {
    const kana = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/content/ja/kana.json'), 'utf8')) as KanaContent;
    const now = T('2026-12-23T07:40:00+09:00');
    const parts = kanaLessonParts(kana, 'kana-h13').length;
    expect(parts).toBe(4);
    for (let p = 1; p <= parts; p++) {
      const s = buildKanaLesson(kana, 'kana-h13', p);
      const outs = answerAll(s);
      const r = await finishSession(s, outs, 120, now + p * 600_000);
      // every part is a normal lesson-like session: completion bonus, lesson credit for the day
      expect(r.xp).toBe(sessionXp(s, outs, { round: false }));
      expect(r.qualified).toBe(true);
      const kanaProgress = useStore.getState().progress.kana;
      if (p < parts) {
        expect(kanaProgress[`kana-h13#${p}`]).toBe(1);
        expect(kanaProgress['kana-h13']).toBeUndefined();
      } else expect(kanaProgress['kana-h13']).toBe(1);
    }
    expect(Object.keys(useStore.getState().progress.kana).sort()).toEqual(['kana-h13', 'kana-h13#1', 'kana-h13#2', 'kana-h13#3']);
    expect(useStore.getState().stats.days[dayKey(now)].done).toContain('kana:ja');
    // a short lesson is recorded under its own id, as before
    const h01 = buildKanaLesson(kana, 'kana-h01');
    await finishSession(h01, answerAll(h01), 60, now + 9_000_000);
    expect(useStore.getState().progress.kana['kana-h01']).toBe(1);
  });
});
