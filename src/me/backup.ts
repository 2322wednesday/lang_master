// Backup payload (docs/SPEC.md §3.16): build the JSON + file name, and validate a pasted / picked
// backup before anything is overwritten. Pure — the share sheet / clipboard / store calls live in
// BackupSection.tsx so they can run synchronously inside the tap (iOS user-activation rules).
import type { PersistedState } from '../types/state';
import type { RevRow } from '../lib/revlog';

export const BACKUP_APP = 'lang-master';

export interface BackupPayload {
  app: typeof BACKUP_APP;
  version: string;
  exportedAt: string;
  state: PersistedState;
  revlog: Record<string, RevRow[]>;
}

const KST_MS = 9 * 3_600_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** Calendar date in Korea (no study-day rollover): "20261222". */
export function kstDateStamp(now: number): string {
  const d = new Date(now + KST_MS);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

export function backupFileName(now: number): string {
  return `lang-master-backup-${kstDateStamp(now)}.json`;
}

export function buildBackup(
  state: PersistedState,
  revlog: Record<string, RevRow[]>,
  version: string,
  now: number = Date.now(),
): { payload: BackupPayload; json: string; fileName: string } {
  const payload: BackupPayload = { app: BACKUP_APP, version, exportedAt: new Date(now).toISOString(), state, revlog };
  return { payload, json: JSON.stringify(payload), fileName: backupFileName(now) };
}

export interface BackupInfo {
  /** epoch ms of the export (null for raw state files) */
  exportedAt: number | null;
  version: string | null;
  cards: number;
  totalXp: number;
  studyDays: number;
  revlogRows: number;
}

export type ParsedBackup =
  | { ok: true; raw: Record<string, unknown>; revlog?: Record<string, RevRow[]>; info: BackupInfo }
  | { ok: false; error: string };

const NOT_BACKUP = 'Lang Master 백업 내용이 아니에요. 내보낸 파일이나 복사한 내용을 그대로 써 주세요.';

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isRow(r: unknown): r is RevRow {
  return Array.isArray(r) && r.length >= 8 && typeof r[0] === 'string' && typeof r[1] === 'number' && typeof r[2] === 'number';
}

/** Keeps only well-formed month buckets ("YYYY-MM") and rows. */
export function sanitizeRevlog(v: unknown): Record<string, RevRow[]> | undefined {
  if (!isObj(v)) return undefined;
  const out: Record<string, RevRow[]> = {};
  for (const [month, rows] of Object.entries(v)) {
    if (!/^\d{4}-\d{2}$/.test(month) || !Array.isArray(rows)) continue;
    out[month] = rows.filter(isRow);
  }
  return out;
}

/** Strips anything around the outermost JSON object (code fences, notes, a BOM). */
function extractJson(text: string): string {
  const t = text.replace(/^\uFEFF/, '').trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  return start >= 0 && end > start ? t.slice(start, end + 1) : t;
}

function toEpoch(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

/** Validates a backup (wrapped `{app:'lang-master', state, revlog}` or a raw saved state). */
export function parseBackup(text: string): ParsedBackup {
  const body = extractJson(text);
  if (!body) return { ok: false, error: '내용이 비어 있어요.' };
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return { ok: false, error: 'JSON 형식이 아니에요. 백업 내용을 처음부터 끝까지 그대로 붙여넣어 주세요.' };
  }
  if (!isObj(data)) return { ok: false, error: NOT_BACKUP };
  const wrapped = data.app === BACKUP_APP;
  const state = wrapped ? data.state : data;
  if (!isObj(state) || !isObj(state.settings) || !isObj(state.cards)) return { ok: false, error: NOT_BACKUP };
  const revlog = wrapped ? sanitizeRevlog(data.revlog) : undefined;
  const stats = isObj(state.stats) ? state.stats : {};
  const days = isObj(stats.days) ? Object.values(stats.days) : [];
  return {
    ok: true,
    raw: data,
    revlog,
    info: {
      exportedAt: wrapped ? toEpoch(data.exportedAt) : null,
      version: wrapped && typeof data.version === 'string' ? data.version : null,
      cards: Object.keys(state.cards).length,
      totalXp: typeof stats.totalXp === 'number' ? stats.totalXp : 0,
      studyDays: days.filter((d) => isObj(d) && d.qualified === true).length,
      revlogRows: revlog ? Object.values(revlog).reduce((n, rows) => n + rows.length, 0) : 0,
    },
  };
}
