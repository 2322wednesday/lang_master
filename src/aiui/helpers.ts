// Pure helpers for the Claude hand-off screens (AiHub, Roleplay, PracticeSet). No React, no store access:
// everything takes plain data so it can be unit-tested (aiui.test.ts).
import type { CourseManifest, Item, Lang, UnitContent } from '../types/content';
import type { ContentRequest, PersistedState, PracticeItemV1, PracticePack, Settings } from '../types/state';
import { kanaReading, plain } from '../lib/ruby';
import { PRACTICE_SCHEMA } from '../ai/practice';
import { claudeCodePracticeNote } from '../ai/templates';
import { nextLesson, unitStatuses } from '../engine/plan';
import { dayKey, diffDays, formatKoDate } from '../lib/dates';

// ---------------------------------------------------------------- requests / 질문함

/** AskClaudeLink saves questions typed while offline as requests with this context prefix. */
export const OFFLINE_PREFIX = 'offline:';

export function isOfflineQuestion(r: ContentRequest): boolean {
  return !!r.context && r.context.startsWith(OFFLINE_PREFIX);
}

/** "offline:ja-u03 · 水" → "ja-u03 · 水" */
export function offlineContext(r: ContentRequest): string {
  return (r.context ?? '').slice(OFFLINE_PREFIX.length).trim();
}

/** Shortens text to `max` code points (never splits a surrogate pair), adding "…" when cut. */
export function clip(text: string, max: number): string {
  const cps = Array.from(text);
  return cps.length > max ? `${cps.slice(0, Math.max(0, max - 1)).join('')}…` : text;
}

/** "[Lang Master · 일본어 질문]\n…" → "일본어 질문"; other text → its first line, shortened. */
export function promptTitle(text: string): string {
  const first = (text.trim().split('\n')[0] ?? '').trim();
  const m = /^\[Lang Master · (.+)\]$/.exec(first);
  return m ? m[1] : clip(first, 40);
}

/** "12월 22일 (월) · 오늘" style label for a timestamp. */
export function whenLabel(at: number, now = Date.now()): string {
  const key = dayKey(at);
  const days = diffDays(key, dayKey(now));
  const rel = days <= 0 ? '오늘' : days === 1 ? '어제' : `${days}일 전`;
  return `${formatKoDate(key)} · ${rel}`;
}

// ---------------------------------------------------------------- items

/** Plain label for an item: "水(みず)" for Japanese with kanji, the text otherwise. */
export function itemLabel(it: Item): string {
  const text = plain(it.text);
  if (it.lang === 'ja') {
    const reading = it.reading || kanaReading(it.text);
    if (reading && reading !== text) return `${text}(${reading})`;
  }
  return text;
}

const normText = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[\s。．.!！?？、,，「」"'“”]/g, '')
    .toLowerCase();

/** Finds the unit item the learner typed (by plain text, reading or markup), ignoring spaces and punctuation. */
export function findItemByText(items: readonly Item[], text: string): Item | undefined {
  const q = normText(text);
  if (!q) return undefined;
  return items.find((it) => [plain(it.text), it.reading ?? '', kanaReading(it.text)].some((v) => v !== '' && normText(v) === q));
}

/** One vocab entry for the practice template: JA "水|みず|물", EN "word | 품사 | 뜻". */
export function vocabLine(it: Item): string {
  const text = plain(it.text);
  if (it.lang === 'ja') return `${text}|${it.reading || kanaReading(it.text)}|${it.meaning}`;
  return `${text} | ${it.pos || (it.kind === 'expression' ? '표현' : '단어')} | ${it.meaning}`;
}

// ---------------------------------------------------------------- role-play

/** Expressions to try in the role-play: the authored list, else the unit's expressions (or words). Ruby markup kept. */
export function roleplayExpressions(unit: UnitContent, max = 6): string[] {
  const given = (unit.roleplay?.targetExpressions ?? []).filter((s) => s.trim() !== '');
  if (given.length) return given;
  const exprs = unit.items.filter((i) => i.kind === 'expression');
  const pool = exprs.length ? exprs : unit.items.filter((i) => i.kind === 'word');
  return pool.slice(0, max).map((i) => i.text);
}

/** Whether Korean pronunciation hints go into a prompt: the setting wins, 'auto' follows the unit. */
export function koPronOn(mode: Settings['koPronMode'], unitShows: boolean | undefined): boolean {
  if (mode === 'always') return true;
  if (mode === 'never') return false;
  return !!unitShows;
}

/**
 * Units worth offering a role-play for, most recent first: per language the last opened unit, the unit of
 * the next lesson, then started/finished units from the furthest back; the two languages are interleaved
 * in the learner's language order. Locked and pending units never appear.
 */
export function recentUnitIds(m: CourseManifest, s: PersistedState): string[] {
  const perLang = s.settings.langOrder.map((lang: Lang) => {
    const status = unitStatuses(m, s, lang);
    const out: string[] = [];
    const add = (id: string | null | undefined) => {
      if (!id || out.includes(id)) return;
      const st = status.get(id);
      if (st === undefined || st === 'pending' || st === 'locked') return;
      out.push(id);
    };
    add(s.progress.lastUnit[lang]);
    add(nextLesson(m, s, lang)?.unit.id);
    const units = m[lang].sections.flatMap((sec) => sec.units);
    for (let i = units.length - 1; i >= 0; i--) {
      const st = status.get(units[i].id);
      if (st === 'active' || st === 'done') add(units[i].id);
    }
    return out;
  });
  const out: string[] = [];
  const longest = perLang.reduce((n, l) => Math.max(n, l.length), 0);
  for (let i = 0; i < longest; i++) for (const list of perLang) if (list[i] && !out.includes(list[i])) out.push(list[i]);
  return out;
}

// ---------------------------------------------------------------- practice packs

/** All items of the given packs as one langmaster.practice.v1 document (first item wins on duplicate ids). */
export function practiceJson(unitId: string, lang: Lang, packs: readonly PracticePack[]): string {
  const seen = new Set<string>();
  const items: PracticeItemV1[] = [];
  for (const p of packs)
    for (const it of p.items) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      items.push(it);
    }
  return JSON.stringify({ schema: PRACTICE_SCHEMA, lang, unit_id: unitId, source: 'claude-chat', items }, null, 2);
}

/** The text pasted into Claude Code: the instruction first, then the JSON in a code block. */
export function practiceCodeMessage(unitId: string, json: string): string {
  return `${claudeCodePracticeNote(unitId)}\n\n\`\`\`json\n${json}\n\`\`\``;
}

/** Item ids of a pasted pack that already exist (on this device or bundled with the app). */
export function duplicateIds(pack: PracticePack, existing: ReadonlySet<string>): string[] {
  return pack.items.map((it) => it.id).filter((id) => existing.has(id));
}
