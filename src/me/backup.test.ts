import { describe, expect, it } from 'vitest';
import { initialState } from '../state/store';
import { emptyDay } from '../lib/gamify';
import type { RevRow } from '../lib/revlog';
import { backupFileName, buildBackup, kstDateStamp, parseBackup, sanitizeRevlog } from './backup';

const T = (iso: string) => Date.parse(iso);

function sampleState() {
  const s = initialState();
  s.settings.onboarded = true;
  s.stats.totalXp = 1234;
  s.stats.days['2026-12-20'] = { ...emptyDay(), qualified: true };
  s.stats.days['2026-12-21'] = { ...emptyDay(), qualified: false };
  s.cards['ja-u01-w01'] = { lang: 'ja', k: 'word', m: 7, s: 3, sf: 1, d: 5, st: 2, ss: 2, due: 0, lr: 0, sd: 1, ls: 0, r: 1, l: 0, intro: 0 };
  return s;
}

const row = (id: string, t: number): RevRow => [id, t, 3, 'recog', 1200, 0, 'R', 2];

describe('backup file', () => {
  it('names the file by the Korean calendar date', () => {
    expect(kstDateStamp(T('2026-12-22T00:30:00+09:00'))).toBe('20261222');
    expect(kstDateStamp(T('2026-12-22T23:59:00+09:00'))).toBe('20261222');
    expect(backupFileName(T('2027-01-01T08:00:00+09:00'))).toBe('lang-master-backup-20270101.json');
  });

  it('round-trips through parseBackup with a summary', () => {
    const now = T('2026-12-22T09:00:00+09:00');
    const revlog = { '2026-12': [row('ja-u01-w01', now), row('ja-u01-w01', now + 1)] };
    const { json, fileName, payload } = buildBackup(sampleState(), revlog, '0.1.0', now);
    expect(fileName).toBe('lang-master-backup-20261222.json');
    expect(payload.app).toBe('lang-master');
    const parsed = parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.info).toEqual({ exportedAt: now, version: '0.1.0', cards: 1, totalXp: 1234, studyDays: 1, revlogRows: 2 });
    expect(parsed.revlog).toEqual(revlog);
    expect((parsed.raw as { state: { settings: { onboarded: boolean } } }).state.settings.onboarded).toBe(true);
  });

  it('accepts pasted text with code fences or a BOM around the JSON', () => {
    const { json } = buildBackup(sampleState(), {}, '0.1.0');
    expect(parseBackup('```json\n' + json + '\n```').ok).toBe(true);
    expect(parseBackup('\uFEFF' + json).ok).toBe(true);
  });

  it('accepts a raw saved state without the wrapper', () => {
    const parsed = parseBackup(JSON.stringify(sampleState()));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.revlog).toBeUndefined();
    expect(parsed.info.exportedAt).toBeNull();
    expect(parsed.info.cards).toBe(1);
  });

  it('rejects empty, broken and foreign JSON with a Korean message', () => {
    for (const text of ['', '   ', '{ "app": "lang-master", ', '[1,2]', '{"hello":"world"}', '{"app":"lang-master","state":{"settings":{}}}']) {
      const parsed = parseBackup(text);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.error).toMatch(/[가-힣]/);
    }
  });

  it('drops malformed revlog months and rows', () => {
    const t = T('2026-12-22T09:00:00+09:00');
    expect(sanitizeRevlog({ '2026-12': [row('a', t), ['bad'], null], nope: [row('b', t)], '2026-11': 'x' })).toEqual({ '2026-12': [row('a', t)] });
    expect(sanitizeRevlog(null)).toBeUndefined();
    expect(sanitizeRevlog([1])).toBeUndefined();
  });
});
