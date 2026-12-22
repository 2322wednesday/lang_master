// Answer diff for the feedback sheet: the learner's answer vs the (closest) accepted answer.
// Words are aligned first (LCS); a wrong word that is close to the expected one is refined to a
// character diff so a typo shows exactly where it is. Case, curly quotes and edge punctuation are
// ignored when comparing (the grader ignores them too), but each side keeps its own spelling.

export type DiffKind = 'same' | 'del' | 'add';

export interface DiffPart {
  kind: DiffKind;
  text: string;
}

export interface AnswerDiff {
  /** the learner's answer: `same` + `del` (wrong or extra) parts */
  given: DiffPart[];
  /** the accepted answer: `same` + `add` (missing or correct) parts */
  expected: DiffPart[];
}

interface Op<T> {
  op: DiffKind;
  a?: T;
  b?: T;
}

/** LCS table guard: longer inputs fall back to "everything changed". */
const MAX_CELLS = 40_000;

/** Longest-common-subsequence alignment of two token lists. */
export function align<T>(a: readonly T[], b: readonly T[], eq: (x: T, y: T) => boolean): Op<T>[] {
  const n = a.length;
  const m = b.length;
  if (n * m > MAX_CELLS) return [...a.map((x) => ({ op: 'del' as const, a: x })), ...b.map((y) => ({ op: 'add' as const, b: y }))];
  // dp[i][j] = LCS length of a[i:] and b[j:]
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Op<T>[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) {
      out.push({ op: 'same', a: a[i++], b: b[j++] });
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ op: 'del', a: a[i++] });
    } else {
      out.push({ op: 'add', b: b[j++] });
    }
  }
  while (i < n) out.push({ op: 'del', a: a[i++] });
  while (j < m) out.push({ op: 'add', b: b[j++] });
  return out;
}

function foldChar(c: string): string {
  return c.normalize('NFKC').toLowerCase().replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"');
}

/** Comparison form of a word: case, curly quotes and leading/trailing punctuation ignored. */
function foldWord(w: string): string {
  return foldChar(w).replace(/^[.,!?;:"()[\]…。、！？「」]+|[.,!?;:"()[\]…。、！？「」]+$/g, '');
}

/** Appends a part, merging it into the previous one when the kind is the same. */
function push(parts: DiffPart[], kind: DiffKind, text: string): void {
  if (!text) return;
  const last = parts[parts.length - 1];
  if (last && last.kind === kind) last.text += text;
  else parts.push({ kind, text });
}

/** Character diff (single words, Japanese). */
export function diffChars(given: string, expected: string): AnswerDiff {
  const out: AnswerDiff = { given: [], expected: [] };
  for (const o of align([...given], [...expected], (x, y) => foldChar(x) === foldChar(y))) {
    if (o.op === 'same') {
      push(out.given, 'same', o.a ?? '');
      push(out.expected, 'same', o.b ?? '');
    } else if (o.op === 'del') push(out.given, 'del', o.a ?? '');
    else push(out.expected, 'add', o.b ?? '');
  }
  return out;
}

/** Edit distance (small strings only). */
function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** A wrong word close enough to the expected one to be shown as a typo (character diff). */
function similarWords(a: string, b: string): boolean {
  const x = foldWord(a);
  const y = foldWord(b);
  const longest = Math.max(x.length, y.length);
  if (!longest) return false;
  return editDistance(x, y) <= Math.max(1, Math.floor(longest / 3));
}

/** Word diff; single wrong words that are close to the expected word become character diffs. */
export function diffWords(given: string, expected: string): AnswerDiff {
  const a = given.trim().split(/\s+/).filter(Boolean);
  const b = expected.trim().split(/\s+/).filter(Boolean);
  const out: AnswerDiff = { given: [], expected: [] };
  const word = (side: DiffPart[], kind: DiffKind, text: string) => {
    // the space joins two changed words into one highlighted run
    if (side.length) push(side, kind !== 'same' && side[side.length - 1].kind === kind ? kind : 'same', ' ');
    push(side, kind, text);
  };
  const flush = (dels: string[], adds: string[]) => {
    if (dels.length === adds.length) {
      dels.forEach((d, k) => {
        const e = adds[k];
        if (!similarWords(d, e)) {
          word(out.given, 'del', d);
          word(out.expected, 'add', e);
          return;
        }
        const inner = diffChars(d, e);
        if (out.given.length) push(out.given, 'same', ' ');
        if (out.expected.length) push(out.expected, 'same', ' ');
        for (const p of inner.given) push(out.given, p.kind, p.text);
        for (const p of inner.expected) push(out.expected, p.kind, p.text);
      });
      return;
    }
    for (const d of dels) word(out.given, 'del', d);
    for (const e of adds) word(out.expected, 'add', e);
  };
  let dels: string[] = [];
  let adds: string[] = [];
  for (const o of align(a, b, (x, y) => foldWord(x) === foldWord(y))) {
    if (o.op === 'same') {
      flush(dels, adds);
      dels = [];
      adds = [];
      word(out.given, 'same', o.a ?? '');
      word(out.expected, 'same', o.b ?? '');
    } else if (o.op === 'del') dels.push(o.a ?? '');
    else adds.push(o.b ?? '');
  }
  flush(dels, adds);
  return out;
}

/** Picks word or character granularity: words when either answer has several words. */
export function answerDiff(given: string, expected: string): AnswerDiff {
  const g = given.trim();
  const e = expected.trim();
  if (!g) return { given: [], expected: e ? [{ kind: 'add', text: e }] : [] };
  return /\s/.test(g) || /\s/.test(e) ? diffWords(g, e) : diffChars(g, e);
}

/** True when the diff has no changed part (answers equal up to case / punctuation). */
export function isSameAnswer(d: AnswerDiff): boolean {
  return d.given.every((p) => p.kind === 'same') && d.expected.every((p) => p.kind === 'same');
}
