// In-flight safety (SPEC §3.5): the answers of the running session are kept in sessionStorage after
// every answer. If the page reloads (iOS may discard a backgrounded web app) and the same route is
// opened again within an hour, the player offers "이어서 하기" (rebuild + skip answered keys).
import type { Format } from '../lib/srs';
import type { Outcome } from '../engine/types';

export interface InflightRecord {
  v: 1;
  /** full hash of the session route, e.g. "#/review/listening?lang=ja" */
  route: string;
  /** Session.id of the session the answers belong to */
  sessionId: string;
  startedAt: number;
  savedAt: number;
  /** study seconds so far */
  seconds: number;
  outcomes: Outcome[];
}

export const INFLIGHT_KEY = 'lm:inflight';
/** Offer to resume only within this time after the last answer. */
export const INFLIGHT_TTL_MS = 60 * 60 * 1000;

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null; // storage disabled
  }
}

const FORMATS = new Set<Format>(['recog', 'guided', 'recall', 'speak']);

function isOutcome(x: unknown): x is Outcome {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.key === 'string' &&
    Array.isArray(o.itemIds) &&
    o.itemIds.every((i) => typeof i === 'string') &&
    typeof o.correct === 'boolean' &&
    FORMATS.has(o.format as Format) &&
    (o.rtMs === null || typeof o.rtMs === 'number') &&
    typeof o.given === 'string' &&
    typeof o.expected === 'string' &&
    typeof o.prompt === 'string'
  );
}

function isRecord(x: unknown): x is InflightRecord {
  if (!x || typeof x !== 'object') return false;
  const r = x as Record<string, unknown>;
  return (
    r.v === 1 &&
    typeof r.route === 'string' &&
    typeof r.sessionId === 'string' &&
    typeof r.startedAt === 'number' &&
    typeof r.savedAt === 'number' &&
    typeof r.seconds === 'number' &&
    Array.isArray(r.outcomes) &&
    r.outcomes.every(isOutcome)
  );
}

/** Saves after every answer. Failing storage (quota, private mode) only loses the safety net. */
export function saveInflight(rec: Omit<InflightRecord, 'v'>): void {
  try {
    storage()?.setItem(INFLIGHT_KEY, JSON.stringify({ v: 1, ...rec }));
  } catch {
    /* ignore */
  }
}

/** The saved answers of this route (and session), if they are recent enough to resume. */
export function readInflight(route: string, sessionId: string, now = Date.now()): InflightRecord | null {
  let parsed: unknown;
  try {
    const raw = storage()?.getItem(INFLIGHT_KEY);
    if (!raw) return null;
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (parsed.route !== route || parsed.sessionId !== sessionId) return null;
  if (!parsed.outcomes.length || now - parsed.savedAt > INFLIGHT_TTL_MS || parsed.savedAt > now + 60_000) return null;
  return parsed;
}

/** Forget the saved answers (session finished, discarded or restarted). */
export function clearInflight(route?: string): void {
  try {
    const s = storage();
    if (!s) return;
    if (route) {
      const raw = s.getItem(INFLIGHT_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (isRecord(parsed) && parsed.route !== route) return;
    }
    s.removeItem(INFLIGHT_KEY);
  } catch {
    try {
      storage()?.removeItem(INFLIGHT_KEY);
    } catch {
      /* ignore */
    }
  }
}
