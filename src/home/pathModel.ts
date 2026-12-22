// Pure helpers behind the learning path (#/learn/:lang), unit page and kana screen.
import type { CourseManifest, Lang, Strand, UnitMeta } from '../types/content';
import type { CardState, PersistedState, Progress, Settings } from '../types/state';
import { kanaBefore, unitDone, type UnitStatus } from '../engine/plan';
import { KANA_PREFIX } from '../lib/items';
import { basicSet, type Script } from './kanaGrid';

export const STRAND_LABEL: Record<Strand, string> = { conversation: '회화', academic: '학술', business: '업무' };

export type StrandFilter = Strand | 'all';
export const STRAND_OPTIONS: { value: StrandFilter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'conversation', label: '회화' },
  { value: 'academic', label: '학술' },
  { value: 'business', label: '업무' },
];

export const BASIC_KANA_COUNT = 46;

/** Basic kana (46 per script) the learner has started learning (a card exists past "new"). */
export function kanaCounts(cards: Record<string, CardState>): Record<Script, number> {
  const out: Record<Script, number> = { hiragana: 0, katakana: 0 };
  const sets: Record<Script, Set<string>> = { hiragana: basicSet('hiragana'), katakana: basicSet('katakana') };
  for (const [id, c] of Object.entries(cards)) {
    if (!id.startsWith(KANA_PREFIX) || c.st === 0) continue;
    const ch = id.slice(KANA_PREFIX.length);
    if (sets.hiragana.has(ch)) out.hiragana++;
    else if (sets.katakana.has(ch)) out.katakana++;
  }
  return out;
}

export interface DeckCount {
  done: number;
  total: number;
  /** sets listed but not generated yet */
  pending: number;
}

/** Introduced words / available words per vocabulary deck (TOEIC "en-t…", C1 "en-d…"). */
export function deckSummary(m: CourseManifest, p: Progress): { toeic: DeckCount; c1: DeckCount } {
  const count = (prefix: string): DeckCount => {
    const out: DeckCount = { done: 0, total: 0, pending: 0 };
    for (const d of m.en.deck) {
      if (!d.id.startsWith(prefix)) continue;
      if (d.pending) {
        out.pending++;
        continue;
      }
      out.total += d.count;
      out.done += Math.min(d.count, p.deck[d.id] ?? 0);
    }
    return out;
  };
  return { toeic: count('en-t'), c1: count('en-d') };
}

export interface CheckpointView {
  id: string;
  title: string;
  level: string;
  afterUnit: string;
  status: 'locked' | 'available' | 'passed';
  best: number | null;
  attempts: number;
}

/** Checkpoints grouped by the unit they follow. */
export function checkpointViews(m: CourseManifest, p: Progress): Map<string, CheckpointView[]> {
  const units = new Map(m.ja.sections.flatMap((s) => s.units).map((u) => [u.id, u]));
  const out = new Map<string, CheckpointView[]>();
  for (const c of m.ja.checkpoints) {
    const rec = p.checkpoints[c.id];
    const unit = units.get(c.afterUnit);
    const status: CheckpointView['status'] = rec?.passedAt ? 'passed' : unit && unitDone(p, unit) ? 'available' : 'locked';
    const view: CheckpointView = { id: c.id, title: c.title, level: c.level, afterUnit: c.afterUnit, status, best: rec ? rec.best : null, attempts: rec?.attempts ?? 0 };
    const list = out.get(c.afterUnit);
    if (list) list.push(view);
    else out.set(c.afterUnit, [view]);
  }
  return out;
}

/** 1-based position of a unit in its language ("3과"); 0 when unknown. */
export function unitNumber(m: CourseManifest, unitId: string): number {
  const lang: Lang = unitId.startsWith('ja-') ? 'ja' : 'en';
  return m[lang].sections.flatMap((s) => s.units).findIndex((u) => u.id === unitId) + 1;
}

/**
 * Why a locked Japanese unit is locked: the kana it needs, or the unit before it.
 * Only the first locked unit gets a note (later ones are simply "잠김").
 */
export function lockNote(m: CourseManifest, s: PersistedState, statuses: Map<string, UnitStatus>, unitId: string): string | null {
  if (statuses.get(unitId) !== 'locked') return null;
  const list = m.ja.sections.flatMap((sec) => sec.units).filter((u) => !u.pending);
  const idx = list.findIndex((u) => u.id === unitId);
  if (idx < 0) return null;
  const prevAllDone = list.slice(0, idx).every((u) => statuses.get(u.id) === 'done');
  if (!prevAllDone) return idx > 0 && statuses.get(list[idx - 1].id) !== 'locked' ? '앞 단원을 마치면 열려요' : null;
  const missing = kanaBefore(m, unitId).filter((k) => !((s.progress.kana[k] ?? 0) > 0)).length;
  return missing > 0 ? `가나 레슨 ${missing}개를 마치면 열려요` : '앞 단원을 마치면 열려요';
}

/** Why a kana lesson is still locked: its unit gate, or the lesson before it. */
export function kanaGateNote(m: CourseManifest, p: Progress, lessonId: string): string {
  const meta = m.ja.kanaLessons.find((k) => k.id === lessonId);
  if (meta?.unlockAfterUnit) {
    const unit = m.ja.sections.flatMap((s) => s.units).find((u) => u.id === meta.unlockAfterUnit);
    if (unit && !unitDone(p, unit)) {
      const n = unitNumber(m, unit.id);
      return n > 0 ? `${n}과를 마치면 열려요` : '앞 단원을 마치면 열려요';
    }
  }
  return '앞 레슨을 마치면 열려요';
}

/** Units with a strand filter applied (EN). */
export function filterUnits(units: UnitMeta[], strand: StrandFilter): UnitMeta[] {
  return strand === 'all' ? units : units.filter((u) => u.strand === strand);
}

/** Show 한글 발음 by default? ('auto' = only in units marked showKoPron; elsewhere tap to reveal). */
export function koPronDefault(settings: Pick<Settings, 'koPronMode'>, unitShowKoPron: boolean | undefined): 'show' | 'tap' | 'hide' {
  if (settings.koPronMode === 'always') return 'show';
  if (settings.koPronMode === 'never') return 'hide';
  return unitShowKoPron ? 'show' : 'tap';
}
