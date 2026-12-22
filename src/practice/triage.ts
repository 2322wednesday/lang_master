// 아는 단어 고르기 (deck triage, SPEC §3.10): one unseen word at a time → [알아요] [몰라요].
// "알아요" opens a 4-choice meaning check; only a correct pick counts the word as known.
// Pure reducer so the flow (including undo) is unit-tested; the screen lives in screens/DeckTriage.tsx.

export interface TriageState {
  /** unseen word ids, in set order */
  ids: string[];
  index: number;
  phase: 'ask' | 'check';
  /** meaning options of the current check (answer = index of the right one) */
  options: string[];
  answer: number;
  picked: number | null;
  /** verified as known */
  known: string[];
  /** one entry per decided word, for "되돌리기" */
  history: { index: number; known: boolean }[];
}

export type TriageAction =
  /** "알아요": options are built by the caller (random) */
  | { type: 'know'; options: string[]; answer: number }
  | { type: 'dontKnow' }
  | { type: 'pick'; choice: number }
  /** leave the check after a pick */
  | { type: 'next' }
  /** "잘 모르겠어요" during the check: stays a new word */
  | { type: 'unsure' }
  | { type: 'undo' };

export function initTriage(ids: string[]): TriageState {
  return { ids, index: 0, phase: 'ask', options: [], answer: 0, picked: null, known: [], history: [] };
}

export function triageDone(s: TriageState): boolean {
  return s.index >= s.ids.length;
}

function advance(s: TriageState, known: boolean): TriageState {
  const id = s.ids[s.index];
  return {
    ...s,
    index: s.index + 1,
    phase: 'ask',
    options: [],
    answer: 0,
    picked: null,
    known: known ? [...s.known, id] : s.known,
    history: [...s.history, { index: s.index, known }],
  };
}

export function triageReducer(s: TriageState, a: TriageAction): TriageState {
  switch (a.type) {
    case 'know':
      if (triageDone(s) || s.phase !== 'ask') return s;
      // nothing to compare with (one-word set): take the learner's word for it
      if (a.options.length < 2) return advance(s, true);
      return { ...s, phase: 'check', options: a.options, answer: a.answer, picked: null };
    case 'dontKnow':
      if (triageDone(s) || s.phase !== 'ask') return s;
      return advance(s, false);
    case 'pick':
      if (s.phase !== 'check' || s.picked !== null || a.choice < 0 || a.choice >= s.options.length) return s;
      return { ...s, picked: a.choice };
    case 'next':
      if (s.phase !== 'check' || s.picked === null) return s;
      return advance(s, s.picked === s.answer);
    case 'unsure':
      if (s.phase !== 'check' || s.picked !== null) return s;
      return advance(s, false);
    case 'undo': {
      if (s.phase === 'check') return { ...s, phase: 'ask', options: [], answer: 0, picked: null };
      const last = s.history[s.history.length - 1];
      if (!last) return s;
      const id = s.ids[last.index];
      return {
        ...s,
        index: last.index,
        phase: 'ask',
        options: [],
        answer: 0,
        picked: null,
        known: last.known ? s.known.filter((k) => k !== id) : s.known,
        history: s.history.slice(0, -1),
      };
    }
  }
}
