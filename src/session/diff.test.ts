import { describe, expect, it } from 'vitest';
import { answerDiff, diffChars, diffWords, isSameAnswer, type DiffPart } from './diff';

const text = (parts: DiffPart[]) => parts.map((p) => p.text).join('');
const changed = (parts: DiffPart[]) =>
  parts
    .filter((p) => p.kind !== 'same')
    .map((p) => p.text)
    .join('');

describe('diffChars', () => {
  it('keeps both answers intact and marks only the changed characters', () => {
    const d = diffChars('recieve', 'receive');
    expect(text(d.given)).toBe('recieve');
    expect(text(d.expected)).toBe('receive');
    expect(changed(d.given).length).toBe(1);
    expect(changed(d.expected).length).toBe(1);
  });

  it('ignores case and curly quotes', () => {
    expect(isSameAnswer(diffChars('Hello', 'hello'))).toBe(true);
    expect(isSameAnswer(diffChars('it’s', "it's"))).toBe(true);
  });

  it('shows missing and extra characters', () => {
    const d = diffChars('みず', 'みずを');
    expect(d.expected).toEqual([
      { kind: 'same', text: 'みず' },
      { kind: 'add', text: 'を' },
    ]);
    expect(d.given).toEqual([{ kind: 'same', text: 'みず' }]);
  });
});

describe('diffWords', () => {
  it('refines a near word into a character diff', () => {
    const d = diffWords('Could you recieve the report', 'Could you receive the report');
    expect(text(d.given)).toBe('Could you recieve the report');
    expect(text(d.expected)).toBe('Could you receive the report');
    expect(changed(d.given)).toBe('i');
  });

  it('marks whole words when they are different', () => {
    const d = diffWords('I will look in to it', 'I will look into it.');
    expect(changed(d.given)).toBe('in to');
    expect(d.given.filter((p) => p.kind === 'del').map((p) => p.text)).toEqual(['in to']);
    expect(d.expected.filter((p) => p.kind === 'add').map((p) => p.text)).toEqual(['into']);
    expect(text(d.expected)).toBe('I will look into it.');
  });

  it('ignores final punctuation and case', () => {
    expect(isSameAnswer(diffWords('fair enough', 'Fair enough.'))).toBe(true);
  });

  it('handles a completely different answer', () => {
    const d = diffWords('call it a day', 'touch base');
    expect(d.given.every((p) => p.kind !== 'add')).toBe(true);
    expect(d.expected.every((p) => p.kind !== 'del')).toBe(true);
    expect(text(d.given)).toBe('call it a day');
    expect(text(d.expected)).toBe('touch base');
  });
});

describe('answerDiff', () => {
  it('treats an empty answer as everything missing', () => {
    expect(answerDiff('  ', 'touch base')).toEqual({ given: [], expected: [{ kind: 'add', text: 'touch base' }] });
  });

  it('uses characters for single words and words for phrases', () => {
    expect(changed(answerDiff('acommodate', 'accommodate').expected)).toBe('c');
    expect(changed(answerDiff('get the ball rolling', 'get the bal rolling').given)).toBe('l');
  });
});
