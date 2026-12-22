// MixedText: Korean lines that quote Japanese keep lang="ja" (and furigana) on the Japanese runs.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MixedText } from './ui';

const html = (text: string, lang: 'en' | 'ja') => renderToStaticMarkup(<MixedText text={text} lang={lang} />);

describe('MixedText', () => {
  it('marks Japanese runs inside Korean text', () => {
    const out = html('(듣기) みずをください', 'ja');
    expect(out.startsWith('<span>(듣기) <span lang="ja">')).toBe(true);
    expect(out.replace(/<[^>]+>/g, '')).toBe('(듣기) みずをください');
    expect(out.indexOf('lang="ja"')).toBeLessThan(out.indexOf('みず'));
  });

  it('keeps furigana of quoted Japanese and leaves Korean as plain text', () => {
    const out = html('{水|みず}を___ (물을 주세요)', 'ja');
    expect(out).toContain('lang="ja"');
    expect(out).toContain('<ruby>水');
    expect(out).toContain('___ (물을 주세요)');
    expect(out).not.toContain('{');
  });

  it('renders target-language text without Hangul as a whole', () => {
    expect(html('{水|みず}をください', 'ja')).toMatch(/^<span[^>]*lang="ja"/);
    expect(html("Let's touch base.", 'en')).toMatch(/^<span[^>]*lang="en"/);
  });

  it('adds no language to Korean-only text', () => {
    expect(html("'circle back'의 뜻은?", 'en')).toBe("<span>&#x27;circle back&#x27;의 뜻은?</span>");
  });
});
