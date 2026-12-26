import { describe, expect, it } from 'vitest';
import { claudeNewChatUrl, cleanField, fitPrompt, iosVersion, longTestPrompt, MAX_URL_LEN_DEFAULT, safariUrl, TEST_PROMPT } from './handoff';
import {
  CAPS,
  claudeCodePracticeNote,
  enQuestion,
  enRoleplay,
  jaQuestion,
  jaRoleplay,
  mistakeQuestion,
  mistakesQuestion,
  mnemonicRequest,
  placeholders,
  practiceRequest,
  render,
  templateText,
  writingReview,
  type TemplateId,
} from './templates';
import { extractJson, parsePractice, tokensSpell } from './practice';
import { progressSummary } from './requests';
import { manifest } from '../lib/content';
import { initialState } from '../state/store';

const ALL: TemplateId[] = ['jaQuestion', 'enExpression', 'mistake', 'mistakes', 'jaRoleplay', 'jaRoleplayVoice', 'enRoleplay', 'enRoleplayVoice', 'practice', 'mnemonic', 'writing'];
const hangul = (n: number) => '가나다라마바사아자차카타파하'.repeat(Math.ceil(n / 14)).slice(0, n);

describe('handoff URL', () => {
  it('encodes spaces as %20 and newlines as %0A, NFC', () => {
    const nfd = '한국어'.normalize('NFD');
    const u = claudeNewChatUrl(`a b\n${nfd}`);
    expect(u.startsWith('https://claude.ai/new?q=a%20b%0A')).toBe(true);
    expect(decodeURIComponent(u.split('?q=')[1])).toBe('a b\n한국어');
    expect(claudeNewChatUrl('x', 'scheme')).toBe('claude://claude.ai/new?q=x');
    expect(claudeNewChatUrl('x', 'copy')).toBe('https://claude.ai/new');
    expect(claudeNewChatUrl(null)).toBe('https://claude.ai/new');
    expect(safariUrl('x')).toBe('x-safari-https://claude.ai/new?q=x');
  });
  it('round-trips Korean, Japanese, emoji and newlines', () => {
    const s = '한국어·日本語(にほんご)·English 😀\n끝';
    expect(decodeURIComponent(claudeNewChatUrl(s).split('?q=')[1])).toBe(s);
    expect(claudeNewChatUrl(TEST_PROMPT)).toContain('%5BLang%20Master%20');
  });
  it('cleans fields without splitting surrogate pairs', () => {
    expect(cleanField('<b>hi</b>', 50)).toBe('＜b＞hi＜/b＞');
    expect(cleanField('😀😀😀😀', 3)).toBe('😀😀…');
    expect(cleanField(undefined, 3)).toBe('');
  });
  it('falls back to copy-only when nothing fits', () => {
    const f = fitPrompt((v) => v.a, { a: hangul(5000) }, [], 4000);
    expect(f.urlPrompt).toBeNull();
    expect(f.full.length).toBe(5000);
  });
  it('builds the long test prompt with its end marker', () => {
    const p = longTestPrompt();
    expect(p.endsWith('끝-1500')).toBe(true);
    expect(claudeNewChatUrl(p).length).toBeGreaterThan(12000);
  });
  it('reads the iOS version', () => {
    expect(iosVersion('Mozilla/5.0 (iPhone; CPU iPhone OS 27_1 like Mac OS X)')).toBe('27.1');
    expect(iosVersion('Mozilla/5.0 (X11; Linux x86_64)')).toBe('');
  });
});

describe('templates', () => {
  it('contain no angle brackets or triple backticks', () => {
    for (const id of ALL) {
      const t = templateText(id);
      expect(t).not.toMatch(/[<>]/);
      expect(t).not.toContain('```');
    }
  });

  const maxed = (id: TemplateId) => Object.fromEntries(placeholders(id).map((k) => [k, hangul(CAPS[k] ?? 60)]));
  it('leave no placeholders after rendering', () => {
    for (const id of ALL) {
      const out = render(templateText(id), maxed(id));
      expect(out, id).not.toMatch(/\{[a-z_]+\}/);
    }
    // the JSON braces of the practice template survive
    expect(render(templateText('practice'), maxed('practice'))).toContain('{"schema":"langmaster.practice.v1"');
  });

  it('fit under 8,000 at maximum field length (or fall back to copy-only under 4,000)', () => {
    const fits = [
      jaQuestion({ unitTitle: hangul(60), jaText: hangul(200), meaningKo: hangul(200), myQuestion: hangul(400), showKoPron: true }),
      enQuestion({ expression: hangul(200), exampleSentence: hangul(400), myQuestion: hangul(400) }),
      mistakeQuestion({ lang: 'ja', unitTitle: hangul(60), exerciseType: '빈칸', question: hangul(500), myAnswer: hangul(300), correctAnswer: hangul(300), extraContext: hangul(300) }),
      mistakesQuestion('en', Array.from({ length: 7 }, () => ({ question: hangul(300), myAnswer: hangul(200), correctAnswer: hangul(200) }))),
      jaRoleplay({ unitTitle: hangul(60), scenarioKo: hangul(300), partnerRole: hangul(80), myRole: hangul(80), goalKo: hangul(200), targetExpressions: hangul(300), showKoPron: true }),
      jaRoleplay({ unitTitle: hangul(60), scenarioKo: hangul(300), partnerRole: hangul(80), myRole: hangul(80), goalKo: hangul(200), targetExpressions: hangul(300), showKoPron: false, voice: true }),
      enRoleplay({ scenario: hangul(300), partnerRole: hangul(80), myRole: hangul(80), goal: hangul(200), targetExpressions: hangul(300), difficulty: 'hard' }),
      enRoleplay({ scenario: hangul(300), partnerRole: hangul(80), myRole: hangul(80), goal: hangul(200), targetExpressions: hangul(300), difficulty: 'easy', voice: true }),
      practiceRequest({ lang: 'ja', unitId: 'ja-u03', unitTitle: hangul(60), canDoKo: hangul(200), vocabList: hangul(600), grammar: hangul(300), existingExamples: hangul(300) }),
      mnemonicRequest({ lang: 'ja', itemText: hangul(200), meaningKo: hangul(200), confusedWith: hangul(200) }),
      writingReview({ task: hangul(300), myText: 'word '.repeat(300) }),
    ];
    for (const f of fits) {
      expect(f.urlPrompt).not.toBeNull();
      expect(claudeNewChatUrl(f.urlPrompt).length).toBeLessThanOrEqual(MAX_URL_LEN_DEFAULT);
    }
    const small = mistakeQuestion({ lang: 'ja', unitTitle: hangul(60), exerciseType: '빈칸', question: hangul(500), myAnswer: hangul(300), correctAnswer: hangul(300) }, 4000);
    if (small.urlPrompt) expect(claudeNewChatUrl(small.urlPrompt).length).toBeLessThanOrEqual(4000);
  });

  it('switch the Korean pronunciation rule with the unit flag', () => {
    expect(jaQuestion({ unitTitle: 'u', jaText: 'すみません', meaningKo: '실례합니다', showKoPron: true }).full).toContain('스미마셍');
    expect(jaQuestion({ unitTitle: 'u', jaText: 'すみません', meaningKo: '실례합니다', showKoPron: false }).full).toContain('한글 발음은 적지 마');
    expect(claudeCodePracticeNote('ja-u03')).toContain('ja-u03');
  });
});

describe('pasted practice items', () => {
  const pack = {
    schema: 'langmaster.practice.v1',
    lang: 'en',
    unit_id: 'en-c01',
    source: 'claude-chat',
    items: [
      { id: 'en-c01-ai01', type: 'mcq', question: 'Pick', choices: ['a', 'b', 'c', 'd'], answer: 1, explain_ko: '설명' },
      { id: 'en-c01-ai02', type: 'cloze', sentence: 'Let me ___ on this.', answer: 'circle back', accept: [], explain_ko: '설명' },
      { id: 'en-c01-ai03', type: 'order', tokens: ['this', 'Let me', 'check'], answer: 'Let me check this.', explain_ko: '설명' },
      { id: 'en-c01-ai04', type: 'translate', source_ko: '다시 얘기해요.', answer: "Let's circle back.", accept: [], explain_ko: '설명' },
      { id: 'en-c01-ai05', type: 'mcq', question: 'Bad', choices: ['a', 'b'], answer: 5 },
    ],
  };
  it('extracts JSON from a fenced block with chatter', () => {
    expect(extractJson('여기요!\n```json\n{"a":1}\n```\n끝')).toBe('{"a":1}');
  });
  it('keeps valid items and reports dropped ones', () => {
    const r = parsePractice('```json\n' + JSON.stringify(pack) + '\n```', 'en-c01', 5);
    expect(r.errors).toEqual([]);
    expect(r.pack?.items.map((i) => i.id)).toEqual(['en-c01-ai01', 'en-c01-ai02', 'en-c01-ai03', 'en-c01-ai04']);
    expect(r.warnings.some((w) => w.includes('ai05'))).toBe(true);
    expect(r.pack?.addedAt).toBe(5);
  });
  it('rejects the wrong unit and broken JSON', () => {
    expect(parsePractice(JSON.stringify(pack), 'en-c02').errors[0]).toContain('다른 단원');
    expect(parsePractice('{"schema":', 'en-c01').errors[0]).toContain('JSON');
  });
  it('checks that order tokens spell the answer', () => {
    expect(tokensSpell(['ください', 'を', '水'], '水をください。')).toBe(true);
    expect(tokensSpell(['a', 'b'], 'abc')).toBe(false);
  });
});

describe('progress summary for Claude Code', () => {
  it('tells the streak of today, not one that has ended', () => {
    const s = initialState();
    s.stats.streak = { ...s.stats.streak, current: 7, longest: 7, lastDay: '2026-12-25', freezes: 0 };
    expect(progressSummary(manifest, s, { now: Date.parse('2026-12-26T12:00:00+09:00') })).toContain('연속 학습 7일');
    expect(progressSummary(manifest, s, { now: Date.parse('2026-12-28T12:00:00+09:00') })).toContain('연속 학습 0일');
  });
});
