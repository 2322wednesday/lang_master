import { describe, expect, it } from 'vitest';
import {
  HOLIDAY_GREETING,
  holidayGreeting,
  holidayOf,
  isHolidaySeason,
  resolveSkin,
  sanitizeSkinSettings,
  seasonEndPatch,
  seasonKey,
  seasonOpenPatch,
  seasonRange,
  shouldAskSeasonEnd,
  skinChoicePatch,
  type SkinSettings,
} from './season';

// Timestamps carry an explicit +09:00 offset: results never depend on the device time zone
// (also run with TZ=UTC and TZ=America/Los_Angeles).
const T = (iso: string) => Date.parse(iso);

describe('holiday season window (study day, 04:00 KST rollover)', () => {
  it('starts on study day Dec 1 (04:00 KST)', () => {
    expect(isHolidaySeason(T('2026-11-30T12:00:00+09:00'))).toBe(false);
    expect(isHolidaySeason(T('2026-12-01T00:30:00+09:00'))).toBe(false); // still study day Nov 30
    expect(isHolidaySeason(T('2026-12-01T03:59:59+09:00'))).toBe(false);
    expect(isHolidaySeason(T('2026-12-01T04:00:00+09:00'))).toBe(true);
  });

  it('ends after study day Jan 6 (Jan 7 04:00 KST)', () => {
    expect(isHolidaySeason(T('2027-01-06T23:59:00+09:00'))).toBe(true);
    expect(isHolidaySeason(T('2027-01-07T03:59:59+09:00'))).toBe(true); // still study day Jan 6
    expect(isHolidaySeason(T('2027-01-07T04:00:00+09:00'))).toBe(false);
  });

  it('covers all of December and New Year, nothing else', () => {
    expect(isHolidaySeason(T('2026-12-22T15:00:00+09:00'))).toBe(true);
    expect(isHolidaySeason(T('2026-12-31T23:00:00+09:00'))).toBe(true);
    expect(isHolidaySeason(T('2027-01-01T10:00:00+09:00'))).toBe(true);
    expect(isHolidaySeason(T('2027-02-14T10:00:00+09:00'))).toBe(false);
    expect(isHolidaySeason(T('2027-07-01T10:00:00+09:00'))).toBe(false);
    expect(isHolidaySeason(new Date(T('2026-12-10T10:00:00+09:00')))).toBe(true);
  });
});

describe('seasonKey / seasonRange', () => {
  it('names the season by its December, also right after it ends', () => {
    expect(seasonKey(T('2026-12-01T04:00:00+09:00'))).toBe('2026-27');
    expect(seasonKey(T('2026-12-22T15:00:00+09:00'))).toBe('2026-27');
    expect(seasonKey(T('2027-01-03T12:00:00+09:00'))).toBe('2026-27');
    expect(seasonKey(T('2027-01-07T04:00:00+09:00'))).toBe('2026-27'); // most recent season
    expect(seasonKey(T('2027-11-30T23:00:00+09:00'))).toBe('2026-27');
    expect(seasonKey(T('2027-12-01T03:59:00+09:00'))).toBe('2026-27'); // study day Nov 30
    expect(seasonKey(T('2027-12-01T04:00:00+09:00'))).toBe('2027-28');
    expect(seasonKey(T('2099-12-05T12:00:00+09:00'))).toBe('2099-00');
  });

  it('gives the first and last study day', () => {
    expect(seasonRange('2026-27')).toEqual({ start: '2026-12-01', end: '2027-01-06' });
  });
});

describe('resolveSkin', () => {
  const inSeason = T('2026-12-22T15:00:00+09:00');
  const offSeason = T('2027-03-02T15:00:00+09:00');

  it('follows the season without a choice', () => {
    expect(resolveSkin({}, inSeason)).toBe('christmas');
    expect(resolveSkin(undefined, inSeason)).toBe('christmas');
    expect(resolveSkin({}, offSeason)).toBe('default');
    expect(resolveSkin({}, T('2027-01-07T03:30:00+09:00'))).toBe('christmas');
    expect(resolveSkin({}, T('2027-01-07T04:00:00+09:00'))).toBe('default');
  });

  it('lets an explicit choice win, in and out of the season', () => {
    expect(resolveSkin({ skin: 'default' }, inSeason)).toBe('default');
    expect(resolveSkin({ skin: 'christmas' }, offSeason)).toBe('christmas');
  });

  it('ignores an unknown stored value', () => {
    expect(resolveSkin({ skin: 'halloween' } as unknown as SkinSettings, offSeason)).toBe('default');
  });
});

describe('season start and the one-time question after the season', () => {
  /** Applies patches like setSettings does ({...settings, ...patch}). */
  const apply = (s: SkinSettings, p: SkinSettings | null): SkinSettings => (p ? { ...s, ...p } : s);

  it('first open in the season stores christmas; never overrides a choice; nothing off-season', () => {
    expect(seasonOpenPatch({}, T('2026-12-22T15:00:00+09:00'))).toEqual({ skin: 'christmas' });
    expect(seasonOpenPatch({ skin: 'default' }, T('2026-12-22T15:00:00+09:00'))).toBeNull();
    expect(seasonOpenPatch({ skin: 'christmas' }, T('2026-12-22T15:00:00+09:00'))).toBeNull();
    expect(seasonOpenPatch({}, T('2027-03-02T15:00:00+09:00'))).toBeNull();
    expect(seasonOpenPatch({}, T('2026-12-01T03:00:00+09:00'))).toBeNull(); // study day Nov 30
  });

  it('asks once after the season, then the skin returns by itself next December', () => {
    let s: SkinSettings = {};
    s = apply(s, seasonOpenPatch(s, T('2026-12-22T15:00:00+09:00')));
    expect(resolveSkin(s, T('2026-12-22T15:00:00+09:00'))).toBe('christmas');
    expect(shouldAskSeasonEnd(s, T('2027-01-06T22:00:00+09:00'))).toBe(false); // still the season
    expect(shouldAskSeasonEnd(s, T('2027-01-07T03:59:00+09:00'))).toBe(false); // study day Jan 6
    const after = T('2027-01-07T08:00:00+09:00');
    expect(resolveSkin(s, after)).toBe('christmas'); // stays until answered
    expect(shouldAskSeasonEnd(s, after)).toBe(true);
    s = apply(s, seasonEndPatch(false, after)); // "기본으로 돌아가기"
    expect(s).toEqual({ skin: undefined, skinAsked: '2026-27' });
    expect(resolveSkin(s, after)).toBe('default');
    expect(shouldAskSeasonEnd(s, after)).toBe(false);
    expect(shouldAskSeasonEnd(s, T('2027-06-01T08:00:00+09:00'))).toBe(false);
    // next season: automatic again
    const dec = T('2027-12-03T09:00:00+09:00');
    expect(resolveSkin(s, dec)).toBe('christmas');
    s = apply(s, seasonOpenPatch(s, dec));
    expect(shouldAskSeasonEnd(s, T('2028-01-07T09:00:00+09:00'))).toBe(true);
  });

  it('keeping christmas stores it and asks again only after the next season', () => {
    let s: SkinSettings = { skin: 'christmas' };
    const after = T('2027-01-08T08:00:00+09:00');
    expect(shouldAskSeasonEnd(s, after)).toBe(true);
    s = apply(s, seasonEndPatch(true, after));
    expect(s).toEqual({ skin: 'christmas', skinAsked: '2026-27' });
    expect(resolveSkin(s, T('2027-05-01T08:00:00+09:00'))).toBe('christmas');
    expect(shouldAskSeasonEnd(s, T('2027-05-01T08:00:00+09:00'))).toBe(false);
    expect(shouldAskSeasonEnd(s, T('2027-12-20T08:00:00+09:00'))).toBe(false);
    expect(shouldAskSeasonEnd(s, T('2028-01-07T08:00:00+09:00'))).toBe(true);
  });

  it('never asks a learner who chose 기본, or who never saw the Christmas skin', () => {
    expect(shouldAskSeasonEnd({ skin: 'default' }, T('2027-01-07T08:00:00+09:00'))).toBe(false);
    expect(shouldAskSeasonEnd({}, T('2027-01-07T08:00:00+09:00'))).toBe(false);
    expect(shouldAskSeasonEnd(undefined, T('2027-01-07T08:00:00+09:00'))).toBe(false);
  });

  it('a pick in 설정 inside the season still gets the question; an off-season pick does not', () => {
    const dec = T('2026-12-10T12:00:00+09:00');
    let s = apply({ skin: 'default' }, skinChoicePatch('christmas', dec));
    expect(s).toEqual({ skin: 'christmas' });
    expect(shouldAskSeasonEnd(s, T('2027-01-07T12:00:00+09:00'))).toBe(true);
    const mar = T('2027-03-02T12:00:00+09:00');
    s = apply({}, skinChoicePatch('christmas', mar));
    expect(s).toEqual({ skin: 'christmas', skinAsked: '2026-27' });
    expect(shouldAskSeasonEnd(s, mar)).toBe(false);
    expect(shouldAskSeasonEnd(s, T('2028-01-07T12:00:00+09:00'))).toBe(true); // after the next season it was used in
    // a pick while the question is pending answers it
    const pending: SkinSettings = { skin: 'christmas' };
    const jan = T('2027-01-09T12:00:00+09:00');
    expect(shouldAskSeasonEnd(pending, jan)).toBe(true);
    expect(shouldAskSeasonEnd(apply(pending, skinChoicePatch('christmas', jan)), jan)).toBe(false);
  });
});

describe('sanitizeSkinSettings', () => {
  it('keeps valid values and blanks the rest (both keys present to overwrite bad ones)', () => {
    expect(sanitizeSkinSettings({ skin: 'christmas', skinAsked: '2026-27', theme: 'dark' })).toEqual({ skin: 'christmas', skinAsked: '2026-27' });
    const bad = sanitizeSkinSettings({ skin: 'halloween', skinAsked: 42 });
    expect(bad).toEqual({ skin: undefined, skinAsked: undefined });
    expect(Object.keys(bad).sort()).toEqual(['skin', 'skinAsked']);
    expect(sanitizeSkinSettings(null)).toEqual({ skin: undefined, skinAsked: undefined });
    expect(sanitizeSkinSettings({ skinAsked: 'yesterday' }).skinAsked).toBeUndefined();
  });
});

describe('holiday greetings (KST calendar date)', () => {
  it('greets on Dec 24, Dec 25, Dec 31 and Jan 1 only', () => {
    expect(holidayOf(T('2026-12-24T09:00:00+09:00'))).toBe('christmas-eve');
    expect(holidayOf(T('2026-12-25T09:00:00+09:00'))).toBe('christmas');
    expect(holidayOf(T('2026-12-31T09:00:00+09:00'))).toBe('new-years-eve');
    expect(holidayOf(T('2027-01-01T09:00:00+09:00'))).toBe('new-year');
    expect(holidayGreeting(T('2026-12-25T09:00:00+09:00'))).toBe(HOLIDAY_GREETING.christmas);
    expect(holidayGreeting(T('2027-01-01T09:00:00+09:00'))).toBe('새해 복 많이 받으세요!');
    for (const iso of ['2026-12-23T09:00:00+09:00', '2026-12-26T09:00:00+09:00', '2027-01-02T09:00:00+09:00', '2027-07-04T09:00:00+09:00'])
      expect(holidayGreeting(T(iso))).toBeNull();
  });

  it('switches at midnight KST, not at the 04:00 study-day rollover', () => {
    expect(holidayOf(T('2026-12-31T23:59:00+09:00'))).toBe('new-years-eve');
    expect(holidayOf(T('2027-01-01T00:00:00+09:00'))).toBe('new-year');
    expect(holidayOf(T('2027-01-01T03:30:00+09:00'))).toBe('new-year');
    expect(holidayOf(T('2026-12-25T00:10:00+09:00'))).toBe('christmas');
    expect(holidayOf(T('2026-12-26T00:00:00+09:00'))).toBeNull();
    // the same instants in UTC terms (Dec 31 15:00Z = Jan 1 00:00 KST)
    expect(holidayOf(Date.parse('2026-12-31T15:00:00Z'))).toBe('new-year');
    expect(holidayOf(Date.parse('2026-12-31T14:59:00Z'))).toBe('new-years-eve');
  });
});
