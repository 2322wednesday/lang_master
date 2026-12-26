// "Claude Code에 보내기": the learner's content requests / questions plus a compact progress summary,
// as one text block to paste into Claude Code (which edits the repo, validates and redeploys).
import type { CourseManifest } from '../types/content';
import type { ContentRequest, PersistedState } from '../types/state';
import { KANA_PREFIX } from '../lib/items';
import { dayKey, formatKoDate } from '../lib/dates';
import { liveStreak, TIERS } from '../lib/gamify';
import { unitDone } from '../engine/plan';

export interface ProgressSummaryOpts {
  /** names for item ids (weak cards / mistakes) — screens resolve them from content */
  names?: Map<string, string>;
  now?: number;
}

function unitLine(m: CourseManifest, s: PersistedState, lang: 'en' | 'ja'): string {
  const units = m[lang].sections.flatMap((sec) => sec.units);
  const done = units.filter((u) => unitDone(s.progress, u));
  const next = units.find((u) => !u.pending && !unitDone(s.progress, u));
  const doneTxt = done.length ? `${done.length}개 완료(마지막 ${done[done.length - 1].id})` : '완료 단원 없음';
  return `${doneTxt}${next ? `, 다음 ${next.id} 「${next.title}」` : ''}`;
}

export function progressSummary(m: CourseManifest, s: PersistedState, opts: ProgressSummaryOpts = {}): string {
  const now = opts.now ?? Date.now();
  const name = (id: string) => opts.names?.get(id) ?? id;
  const cards = Object.entries(s.cards);
  const lines: string[] = [];
  for (const lang of ['ja', 'en'] as const) {
    const mine = cards.filter(([, c]) => c.lang === lang && !c.hidden);
    const mature = mine.filter(([, c]) => c.s >= 21).length;
    const leeches = mine.filter(([, c]) => c.ss === 3).map(([id]) => name(id));
    const kana = lang === 'ja' ? mine.filter(([id]) => id.startsWith(KANA_PREFIX)).length : 0;
    const label = lang === 'ja' ? '일본어' : '영어';
    lines.push(`- ${label}: ${unitLine(m, s, lang)}`);
    lines.push(`  카드 ${mine.length}개(장기 기억 ${mature}개${kana ? `, 가나 ${kana}자` : ''})${leeches.length ? ` · 약점 카드: ${leeches.slice(0, 8).join(', ')}` : ''}`);
  }
  const deck = m.en.deck.filter((d) => d.id.startsWith('en-t'));
  if (deck.length) {
    const total = deck.reduce((a, d) => a + d.count, 0);
    const learned = deck.reduce((a, d) => a + (s.progress.deck[d.id] ?? 0), 0);
    lines.push(`- TOEIC 단어장: ${learned}/${total}개`);
  }
  const since = now - 7 * 86_400_000;
  const recent = s.mistakes.filter((x) => x.at >= since && !x.cleared);
  if (recent.length) {
    const byExpected = new Map<string, number>();
    for (const x of recent) byExpected.set(x.expected, (byExpected.get(x.expected) ?? 0) + 1);
    const top = [...byExpected.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([e, n]) => `${e}${n > 1 ? `(${n}회)` : ''}`);
    lines.push(`- 최근 7일 오답 ${recent.length}개: ${top.join(', ')}`);
  }
  const checkpoints = Object.entries(s.progress.checkpoints);
  if (checkpoints.length) lines.push(`- JLPT 점검: ${checkpoints.map(([id, r]) => `${id} 최고 ${r.best}점`).join(', ')}`);
  lines.push(`- 하루 목표: ${TIERS[s.settings.goalTier].label} · 연속 학습 ${liveStreak(s.stats.streak, dayKey(now), s.stats.days).current}일`);
  return lines.join('\n');
}

export function claudeCodeMessage(m: CourseManifest, s: PersistedState, requests: ContentRequest[], opts: ProgressSummaryOpts = {}): string {
  const now = opts.now ?? Date.now();
  const reqLines = requests.length
    ? requests
        .map((r, i) => `${i + 1}) [${r.kind === 'question' ? '질문' : '요청'} · ${formatKoDate(dayKey(r.at))}${r.context ? ` · ${r.context}` : ''}] ${r.text.trim()}`)
        .join('\n')
    : '(따로 적은 요청 없음 — 아래 학습 현황을 보고 다음에 필요한 연습을 제안해 줘)';
  return `[Lang Master → Claude Code]
Lang Master 저장소(lang_master)에서 아래 요청을 처리해 줘. 새 콘텐츠는 scripts/validate-content.mjs로 검증하고, 질문에는 답해 주고, 바뀐 점을 요약한 뒤 배포까지 해 줘.

요청:
${reqLines}

학습 현황(${formatKoDate(dayKey(now))} 기준):
${progressSummary(m, s, opts)}`;
}
