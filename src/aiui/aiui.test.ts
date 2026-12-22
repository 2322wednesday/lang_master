import { describe, expect, it } from 'vitest';
import type { CourseManifest, Item, UnitContent, UnitMeta } from '../types/content';
import type { ContentRequest, PracticePack } from '../types/state';
import { initialState } from '../state/store';
import { claudeNewChatUrl, longTestPrompt, MAX_URL_LEN_DEFAULT } from '../ai/handoff';
import { extractJson, parsePractice } from '../ai/practice';
import { formatKoDate } from '../lib/dates';
import {
  duplicateIds,
  findItemByText,
  isOfflineQuestion,
  itemLabel,
  koPronOn,
  offlineContext,
  practiceCodeMessage,
  practiceJson,
  promptTitle,
  recentUnitIds,
  roleplayExpressions,
  vocabLine,
  whenLabel,
} from './helpers';
import { answerKeys, maxUrlLenOf, MEDIUM_MARKER, mediumTestPrompt, nextStep, routeOf, safariOkOf, stepGroup, type Runs, type StepId } from './calibration';

const T = (iso: string) => Date.parse(iso);

const item = (p: Partial<Item> & Pick<Item, 'id' | 'text' | 'meaning'>): Item => ({
  lang: p.id.startsWith('ja-') ? 'ja' : 'en',
  kind: 'word',
  examples: [],
  ...p,
});

const mizu = item({ id: 'ja-u01-w01', text: '{水|みず}', reading: 'みず', meaning: '물', pos: '명사' });
const coffee = item({ id: 'ja-u01-w02', text: 'コーヒー', reading: 'コーヒー', meaning: '커피' });
const kudasai = item({ id: 'ja-u01-e01', kind: 'expression', text: '〜をください', reading: '〜をください', meaning: '~을 주세요' });
const followUp = item({ id: 'en-c01-w01', text: 'follow up', meaning: '후속 조치하다', pos: '구동사' });
const touchBase = item({ id: 'en-c01-e01', kind: 'expression', text: 'touch base', meaning: '잠깐 연락하다' });

describe('item helpers', () => {
  it('labels items with their reading only when it adds something', () => {
    expect(itemLabel(mizu)).toBe('水(みず)');
    expect(itemLabel(coffee)).toBe('コーヒー');
    expect(itemLabel(followUp)).toBe('follow up');
  });

  it('finds the typed item by text, reading or case-insensitively', () => {
    const items = [mizu, coffee, kudasai, followUp];
    expect(findItemByText(items, '水')?.id).toBe('ja-u01-w01');
    expect(findItemByText(items, ' みず。')?.id).toBe('ja-u01-w01');
    expect(findItemByText(items, 'Follow Up')?.id).toBe('en-c01-w01');
    expect(findItemByText(items, 'touch base')).toBeUndefined();
    expect(findItemByText(items, '   ')).toBeUndefined();
  });

  it('formats vocab lines in the curriculum pipe format', () => {
    expect(vocabLine(mizu)).toBe('水|みず|물');
    expect(vocabLine(followUp)).toBe('follow up | 구동사 | 후속 조치하다');
    expect(vocabLine(touchBase)).toBe('touch base | 표현 | 잠깐 연락하다');
  });
});

describe('role-play helpers', () => {
  const unit = (over: Partial<UnitContent>): UnitContent => ({
    id: 'ja-u01',
    lang: 'ja',
    title: '카페',
    canDo: '주문할 수 있어요.',
    items: [mizu, coffee, kudasai],
    grammar: [],
    lessons: [],
    dialogues: [],
    exercises: [],
    ...over,
  });
  const rp = { title: '주문', scenario: '카페', myRole: '손님', aiRole: '점원', goals: ['주문하기'] };

  it('uses the authored expressions, else the unit expressions, else words', () => {
    expect(roleplayExpressions(unit({ roleplay: { ...rp, targetExpressions: ['{水|みず}をください', ' '] } }))).toEqual(['{水|みず}をください']);
    expect(roleplayExpressions(unit({ roleplay: rp }))).toEqual(['〜をください']);
    expect(roleplayExpressions(unit({ items: [mizu, coffee] }), 1)).toEqual(['{水|みず}']);
  });

  it('lets the 한글 발음 setting override the unit flag', () => {
    expect(koPronOn('auto', true)).toBe(true);
    expect(koPronOn('auto', undefined)).toBe(false);
    expect(koPronOn('always', false)).toBe(true);
    expect(koPronOn('never', true)).toBe(false);
  });

  it('lists recent unlocked units, interleaving the languages', () => {
    const meta = (id: string, lessons: number, pending = false): UnitMeta => ({
      id,
      lang: id.startsWith('ja-') ? 'ja' : 'en',
      title: id,
      canDo: '',
      lessons: Array.from({ length: lessons }, (_, i) => ({ id: `${id}-l${i + 1}`, title: `L${i + 1}` })),
      itemCount: 3,
      pending,
    });
    const m: CourseManifest = {
      version: 't',
      generatedAt: '',
      ja: { sections: [{ id: 'a', title: 'a', description: '', units: [meta('ja-u01', 2), meta('ja-u02', 1), meta('ja-u03', 1), meta('ja-u04', 0, true)] }], kanaLessons: [], checkpoints: [] },
      en: { sections: [{ id: 'c', title: 'c', description: '', units: [meta('en-c01', 1), meta('en-c02', 1), meta('en-a01', 1)] }], deck: [] },
    };
    const s = initialState();
    s.progress.lessons = { 'ja-u01-l1': 1, 'ja-u01-l2': 1, 'en-c02-l1': 1 };
    s.progress.lastUnit = { en: 'en-a01' };
    expect(recentUnitIds(m, s)).toEqual(['ja-u02', 'en-a01', 'ja-u01', 'en-c02']);
    s.settings.langOrder = ['en', 'ja'];
    expect(recentUnitIds(m, s)).toEqual(['en-a01', 'ja-u02', 'en-c02', 'ja-u01']);
  });
});

describe('requests and 질문함', () => {
  const req = (context?: string): ContentRequest => ({ id: 'r', at: 0, kind: 'question', text: 'x', context });

  it('recognises questions saved offline', () => {
    expect(isOfflineQuestion(req('offline:ja-u03 · 水'))).toBe(true);
    expect(isOfflineQuestion(req('ja-u03'))).toBe(false);
    expect(isOfflineQuestion(req())).toBe(false);
    expect(offlineContext(req('offline: ja-u03 · 水'))).toBe('ja-u03 · 水');
  });

  it('titles saved prompts by their template header', () => {
    expect(promptTitle('[Lang Master · 일본어 질문]\n나는…')).toBe('일본어 질문');
    expect(promptTitle('그냥 질문이에요\n둘째 줄')).toBe('그냥 질문이에요');
    expect(Array.from(promptTitle('가'.repeat(60))).length).toBe(40);
  });

  it('labels dates relative to the study day', () => {
    const now = T('2026-12-22T10:00:00+09:00');
    expect(whenLabel(now, now)).toBe(`${formatKoDate('2026-12-22')} · 오늘`);
    expect(whenLabel(T('2026-12-21T10:00:00+09:00'), now)).toBe(`${formatKoDate('2026-12-21')} · 어제`);
    expect(whenLabel(T('2026-12-12T10:00:00+09:00'), now)).toBe(`${formatKoDate('2026-12-12')} · 10일 전`);
  });
});

describe('practice packs for Claude Code', () => {
  const pack = (addedAt: number, ids: string[]): PracticePack => ({
    unitId: 'en-c01',
    lang: 'en',
    addedAt,
    items: ids.map((id) => ({ id, type: 'translate', source_ko: '확인해 볼게요.', answer: "I'll check.", accept: [], explain_ko: '기본 표현' })),
  });

  it('merges packs into one valid langmaster.practice.v1 document', () => {
    const json = practiceJson('en-c01', 'en', [pack(1, ['en-c01-ai01', 'en-c01-ai02']), pack(2, ['en-c01-ai02', 'en-c01-ai03'])]);
    const doc = JSON.parse(json) as { schema: string; unit_id: string; items: { id: string }[] };
    expect(doc.schema).toBe('langmaster.practice.v1');
    expect(doc.items.map((i) => i.id)).toEqual(['en-c01-ai01', 'en-c01-ai02', 'en-c01-ai03']);
    const parsed = parsePractice(json, 'en-c01');
    expect(parsed.errors).toEqual([]);
    expect(parsed.pack?.items).toHaveLength(3);
  });

  it('puts the Claude Code note before the JSON block', () => {
    const json = practiceJson('en-c01', 'en', [pack(1, ['en-c01-ai01'])]);
    const msg = practiceCodeMessage('en-c01', json);
    expect(msg.startsWith('아래 JSON(langmaster.practice.v1)을 en-c01')).toBe(true);
    expect(extractJson(msg)).toBe(json);
  });

  it('reports ids that already exist', () => {
    expect(duplicateIds(pack(1, ['a', 'b']), new Set(['b', 'c']))).toEqual(['b']);
  });
});

describe('Claude connection test', () => {
  const walk = (answers: Runs): StepId[] => {
    const path: StepId[] = ['intro'];
    let step: StepId = 'intro';
    while (step !== 'summary') {
      step = nextStep(step, answers);
      path.push(step);
    }
    return path;
  };

  it('skips the scheme step when the universal link passes both runs', () => {
    const r: Runs = { u1: 'filled', u2: 'filled', long: 'marker' };
    expect(walk(r)).toEqual(['intro', 'u1', 'u2', 'long', 'extra', 'summary']);
    expect(routeOf(r)).toBe('universal');
    expect(maxUrlLenOf(r)).toBe(12000);
  });

  it('falls back to the scheme when a cold start loses the text', () => {
    const r: Runs = { u1: 'filled', u2: 'empty', s1: 'filled', s2: 'filled', long: 'cut', medium: 'marker' };
    expect(walk(r)).toEqual(['intro', 'u1', 'u2', 's1', 's2', 'long', 'medium', 'extra', 'summary']);
    expect(routeOf(r)).toBe('scheme');
    expect(maxUrlLenOf(r)).toBe(MAX_URL_LEN_DEFAULT);
  });

  it('uses copy-only when no route fills the composer', () => {
    const r: Runs = { u1: 'web', s1: 'nothing' };
    expect(walk(r)).toEqual(['intro', 'u1', 's1', 'extra', 'summary']);
    expect(routeOf(r)).toBe('copy');
    expect(maxUrlLenOf(r)).toBe(MAX_URL_LEN_DEFAULT);
    expect(routeOf({ u1: 'filled', u2: 'filled', s1: 'filled' })).toBe('universal');
    expect(routeOf({ s1: 'filled', s2: 'empty' })).toBe('copy');
  });

  it('drops to 4,000 when even the medium prompt is cut', () => {
    expect(maxUrlLenOf({ u1: 'filled', u2: 'filled', long: 'empty', medium: 'cut' })).toBe(4000);
    expect(maxUrlLenOf({ u1: 'filled', u2: 'filled', long: 'cut' })).toBe(MAX_URL_LEN_DEFAULT);
  });

  it('keeps the previous Safari result unless it was tested', () => {
    expect(safariOkOf({})).toBeUndefined();
    expect(safariOkOf({ safari: 'filled' })).toBe(true);
    expect(safariOkOf({ safari: 'login' })).toBe(false);
  });

  it('maps steps to answers and progress groups', () => {
    expect(answerKeys('u2')).toEqual(['u2']);
    expect(answerKeys('extra')).toEqual(['safari', 'share']);
    expect(answerKeys('intro')).toEqual([]);
    expect([stepGroup('intro'), stepGroup('u2'), stepGroup('s1'), stepGroup('medium'), stepGroup('summary')]).toEqual([0, 1, 2, 3, 4]);
  });

  it('builds a medium prompt just under the default URL budget', () => {
    const p = mediumTestPrompt();
    expect(p.endsWith(`\n${MEDIUM_MARKER}`)).toBe(true);
    for (const route of ['universal', 'scheme'] as const) {
      const len = claudeNewChatUrl(p, route).length;
      expect(len).toBeGreaterThan(7000);
      expect(len).toBeLessThanOrEqual(MAX_URL_LEN_DEFAULT);
    }
    expect(claudeNewChatUrl(longTestPrompt(), 'scheme').length).toBeGreaterThan(12000);
  });
});
