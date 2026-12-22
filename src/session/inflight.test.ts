import { afterEach, describe, expect, it } from 'vitest';
import type { Outcome } from '../engine/types';
import { clearInflight, INFLIGHT_KEY, INFLIGHT_TTL_MS, readInflight, saveInflight } from './inflight';

const o: Outcome = {
  key: 'gen:meaning:ja-u01-w01',
  itemIds: ['ja-u01-w01'],
  correct: false,
  redrill: false,
  nearMiss: false,
  hint: false,
  gaveUp: false,
  hardCap: false,
  format: 'recog',
  rtMs: null,
  slowMs: 6000,
  given: '물',
  expected: '커피',
  prompt: 'コーヒー',
};

const NOW = Date.parse('2026-12-22T09:00:00+09:00');
const rec = (extra: Partial<Parameters<typeof saveInflight>[0]> = {}) =>
  saveInflight({ route: '#/lesson/ja-u01-l1', sessionId: 'lesson:ja-u01-l1', startedAt: NOW - 120_000, savedAt: NOW - 60_000, seconds: 55, outcomes: [o], ...extra });

afterEach(() => sessionStorage.clear());

describe('in-flight record', () => {
  it('round-trips for the same route and session', () => {
    rec();
    const r = readInflight('#/lesson/ja-u01-l1', 'lesson:ja-u01-l1', NOW);
    expect(r?.outcomes).toEqual([o]);
    expect(r?.seconds).toBe(55);
  });

  it('ignores other routes, other sessions, stale or empty records', () => {
    rec();
    expect(readInflight('#/lesson/ja-u01-l2', 'lesson:ja-u01-l1', NOW)).toBeNull();
    expect(readInflight('#/lesson/ja-u01-l1', 'lesson:ja-u01-l2', NOW)).toBeNull();
    expect(readInflight('#/lesson/ja-u01-l1', 'lesson:ja-u01-l1', NOW + INFLIGHT_TTL_MS)).toBeNull();
    rec({ outcomes: [] });
    expect(readInflight('#/lesson/ja-u01-l1', 'lesson:ja-u01-l1', NOW)).toBeNull();
  });

  it('survives corrupted storage', () => {
    sessionStorage.setItem(INFLIGHT_KEY, '{not json');
    expect(readInflight('#/lesson/ja-u01-l1', 'lesson:ja-u01-l1', NOW)).toBeNull();
    sessionStorage.setItem(INFLIGHT_KEY, JSON.stringify({ v: 1, route: '#/lesson/ja-u01-l1', outcomes: [{ key: 1 }] }));
    expect(readInflight('#/lesson/ja-u01-l1', 'lesson:ja-u01-l1', NOW)).toBeNull();
  });

  it('clears only the matching route when one is given', () => {
    rec();
    clearInflight('#/review/en');
    expect(sessionStorage.getItem(INFLIGHT_KEY)).not.toBeNull();
    clearInflight('#/lesson/ja-u01-l1');
    expect(sessionStorage.getItem(INFLIGHT_KEY)).toBeNull();
    rec();
    clearInflight();
    expect(sessionStorage.getItem(INFLIGHT_KEY)).toBeNull();
  });
});
