import { describe, expect, it } from 'vitest';
import { gradeBuild, gradeType, normalizeAnswer } from './grade';
import type { BuildStep, TypeStep } from './types';

const type = (answers: string[]): TypeStep => ({ kind: 'type', key: 'k', lang: 'en', itemIds: [], instruction: '', prompt: '', answers });

describe('normalizeAnswer', () => {
  it('handles contractions, case, punctuation and ruby', () => {
    expect(normalizeAnswer("I'm down!", 'en')).toBe('i am down');
    expect(normalizeAnswer('I am  down.', 'en')).toBe('i am down');
    expect(normalizeAnswer('{水|みず}を ください。', 'ja')).toBe('水をください');
  });
});

describe('gradeType', () => {
  it('accepts exact, contraction variants and small typos', () => {
    expect(gradeType(type(["That's fair enough."]), 'that is fair enough').correct).toBe(true);
    const t = gradeType(type(['Let me circle back on that.']), 'let me cirle back on that');
    expect(t.correct).toBe(true);
    expect(t.typo).toBe(true);
    expect(gradeType(type(['I see.']), 'I sea').correct).toBe(false);
    expect(gradeType(type(['reimburse']), 'reimbursed').correct).toBe(true);
    expect(gradeType(type(['reimburse']), '').correct).toBe(false);
  });
});

describe('gradeBuild', () => {
  const step: BuildStep = {
    kind: 'build', key: 'b', lang: 'ja', itemIds: [], instruction: '', prompt: '물 주세요.', promptLang: 'ko',
    bank: [], answers: [['{水|みず}を', 'ください。']],
  };
  it('compares chunk sequences', () => {
    expect(gradeBuild(step, ['{水|みず}を', 'ください。']).correct).toBe(true);
    expect(gradeBuild(step, ['ください。', '{水|みず}を']).correct).toBe(false);
  });
});
