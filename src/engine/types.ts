// Session engine model: a Session is an ordered list of Steps (cards and graded exercises).
// Builders (engine/build.ts) turn content into Sessions; the player (screens/session) renders Steps;
// outcomes are applied to SRS/XP/progress by engine/finish.ts.
import type { Dialogue, GrammarPoint, Item, Lang } from '../types/content';
import type { Format } from '../lib/srs';

/** Language of a displayed string: target language or Korean. */
export type TextLang = Lang | 'ko';

export type ChoiceMode =
  | 'meaning' // target text (+audio) → Korean meaning
  | 'reverse' // Korean meaning → target text
  | 'listen' // audio only → target text or meaning
  | 'fill' // sentence with ___ → word
  | 'respond' // what they said → best response
  | 'fix' // pick the natural / correct version
  | 'kana-read' // kana → sound (한글/romaji)
  | 'kana-listen' // sound → kana
  | 'kanji-read' // kanji word → reading
  | 'story' // dialogue comprehension
  | 'test'; // checkpoint / authored mcq

export interface Choice {
  text: string;
  lang: TextLang;
  /** the item this choice stands for (confusion pairs) */
  itemId?: string;
  /**
   * Shown under the choice once the answer is revealed (never in exam mode): the other side of what the
   * choice stands for — a word's Korean meaning, the target text of a Korean meaning, the kana of a sound —
   * or an authored exercise's `choicesKo` entry. Absent or "" = nothing.
   */
  note?: string;
  /** language of `note` (default 'ko'); 'ja' notes may carry ruby markup */
  noteLang?: TextLang;
}

interface StepBase {
  /** stable identity used for mistakes/outcomes, e.g. "gen:meaning:ja-u01-w01", "auth:ja-u01-x03" */
  key: string;
  lang: Lang;
  /** items practiced by this step (SRS credit) */
  itemIds: string[];
  /** checkpoint section title (shown as a header when it changes) */
  section?: string;
  /** stage-ladder format family (rating rules, XP); defaults from formatOf() */
  format?: Format;
  /** answers slower than this are rated Hard (ms) */
  slowMs?: number;
}

export interface ChoiceStep extends StepBase {
  kind: 'choice';
  mode: ChoiceMode;
  /** Korean instruction line, e.g. "알맞은 뜻을 고르세요" */
  instruction: string;
  /** main prompt text (may contain ruby markup when promptLang is ja) */
  prompt?: string;
  promptLang?: TextLang;
  /** lines spoken automatically (listening); prompt text may be hidden until answered */
  audio?: string[];
  /** who says each line of `audio` when that matters (ListenExercise.voices) */
  voices?: ('f' | 'm')[];
  hidePromptUntilAnswered?: boolean;
  /** Korean situation (respond) */
  situation?: string;
  /** reading passage (checkpoint reading sections), target language */
  passage?: string;
  /** a target-language sentence shown under the prompt (e.g. the awkward sentence in "fix") */
  quote?: string;
  /** sentence containing "___" (fill) */
  sentence?: string;
  /**
   * EN: tap-to-gloss key of `sentence` when it was cut from an example (generated fill): the revealed
   * sentence borrows that example's glosses (lib/gloss.ts). Absent = the sentence's own text.
   */
  glossKey?: string;
  /** Korean translation shown under the sentence */
  translation?: string;
  choices: Choice[];
  answer: number;
  /** Korean explanation shown after answering */
  explanation?: string;
  /** spoken after answering (e.g. the full sentence of a fill-in) */
  answerAudio?: string;
  /** listening transcript revealed after answering */
  transcript?: string[];
}

export interface BuildStep extends StepBase {
  kind: 'build';
  instruction: string;
  /** Korean sentence to translate, or the target text for listen-build (hidden) */
  prompt: string;
  promptLang: TextLang;
  audio?: string[];
  /** shuffled tiles (correct chunks + distractors) */
  bank: string[];
  /** accepted chunk orders; the first is the canonical answer */
  answers: string[][];
  /** dictation: the prompt is the target sentence, hidden behind a speaker button until answered */
  listenOnly?: boolean;
  translation?: string;
  explanation?: string;
}

export interface MatchStep extends StepBase {
  kind: 'match';
  instruction: string;
  /** `say`: what the left side sounds like when that is not its text (Item.ttsText) */
  pairs: { id: string; left: string; leftLang: TextLang; right: string; rightLang: TextLang; say?: string }[];
}

export interface TypeStep extends StepBase {
  kind: 'type';
  instruction: string;
  /** Korean prompt (meaning) */
  prompt: string;
  /** cloze: English sentence with "___" where the answer goes */
  sentence?: string;
  /** tap-to-gloss key of `sentence` when it was cut from an example (see ChoiceStep.glossKey) */
  glossKey?: string;
  /** Korean translation of the sentence */
  translation?: string;
  /** full sentence spoken after answering */
  answerAudio?: string;
  /** accepted answers (first = canonical) */
  answers: string[];
  /** e.g. first letters "F_ e_" */
  hint?: string;
  explanation?: string;
}

/**
 * Speaking card, self-checked (speech recognition is an optional beta helper).
 * recall: Korean front → say it → flip (answer + audio) → 못 말함 / 머뭇거림 / 정확히.
 * shadow: target text + audio → repeat aloud (optionally record & compare) → self-check.
 */
export interface SpeakStep extends StepBase {
  kind: 'speak';
  mode: 'recall' | 'shadow';
  instruction: string;
  /** target sentence (ruby allowed) */
  text: string;
  /** what it sounds like when that is not `text` (Item.ttsText) */
  say?: string;
  /** Korean meaning (front side in recall mode) */
  translation: string;
  koPron?: string;
}

export interface IntroStep extends StepBase {
  kind: 'intro';
  item: Item;
  /** show 한글 발음 by default */
  showKoPron: boolean;
}

export interface TipStep extends StepBase {
  kind: 'tip';
  grammar: GrammarPoint;
  /** Korean eyebrow of the card (default "문법 포인트"), e.g. "알아 두기" for a kana lesson's notes */
  label?: string;
}

export interface StoryStep extends StepBase {
  kind: 'story';
  dialogue: Dialogue;
  showKoPron: boolean;
}

export type Step = ChoiceStep | BuildStep | MatchStep | TypeStep | SpeakStep | IntroStep | TipStep | StoryStep;
export type GradedStep = ChoiceStep | BuildStep | MatchStep | TypeStep | SpeakStep;

export function isGraded(s: Step): s is GradedStep {
  return s.kind === 'choice' || s.kind === 'build' || s.kind === 'match' || s.kind === 'type' || s.kind === 'speak';
}

/** Result of answering one graded step once (retries produce more outcomes with the same key). */
export interface Outcome {
  key: string;
  itemIds: string[];
  correct: boolean;
  /** a re-drill after an earlier wrong answer */
  redrill?: boolean;
  /** typed answer accepted with a small typo */
  nearMiss?: boolean;
  /** penalised hint used (first letter, 한글 발음 reveal outside showKoPron units) */
  hint?: boolean;
  /** "모르겠어요" / reveal */
  gaveUp?: boolean;
  /** speaking self-check: 1 못 말함, 2 머뭇거림, 3 정확히 */
  selfGrade?: 1 | 2 | 3;
  /** rating capped at Hard (never Again): a match pair that was mismatched, or ≥ 3 prompt replays */
  hardCap?: boolean;
  /**
   * match exercise: this pair was mismatched at least once. The pair still ends correct (FSRS: Hard via
   * hardCap) but was not right the first time: no first-try accuracy, XP or "perfect" for it.
   */
  mismatched?: boolean;
  format: Format;
  /** response time (null when unreliable: page hidden, > 60 s, audio still playing) */
  rtMs: number | null;
  slowMs?: number;
  /** answer the learner gave / expected (mistake log & Claude explanation) */
  given: string;
  expected: string;
  prompt: string;
  /** wrong choice that is another item (confusion pairs) */
  confusedWith?: string;
}

export type SessionType =
  | 'reteach'
  | 'practice'
  | 'lesson'
  | 'story'
  | 'unitReview'
  | 'kana'
  | 'review'
  | 'deck'
  | 'mistakes'
  | 'listening'
  | 'speaking'
  | 'checkpoint';

export interface Session {
  id: string;
  type: SessionType;
  lang: Lang;
  title: string;
  steps: Step[];
  /** items introduced now (enter SRS at the end) */
  newItemIds: string[];
  /** items reviewed now (rated at the end) */
  reviewItemIds: string[];
  unitId?: string;
  lessonId?: string;
  kanaLessonId?: string;
  /** a long kana lesson is played in parts: this session is part `index` of `count` (1-based) */
  kanaPart?: { index: number; count: number };
  checkpointId?: string;
  deckSetId?: string;
  /** XP before bonuses */
  xpBase: number;
  /** wrong answers are re-asked at the end (lessons yes, tests no) */
  retryWrong: boolean;
  /** pass mark in % (checkpoints) */
  passScore?: number;
  /** ended early with "지금까지 푼 것만 저장" (no completion bonus; counts for the streak like practice) */
  partial?: boolean;
}

/** Default format family of a step (stage ladder). */
export function formatOf(s: Step): Format {
  if (s.format) return s.format;
  switch (s.kind) {
    case 'choice':
      return s.mode === 'reverse' || s.mode === 'fill' || s.mode === 'respond' || s.mode === 'fix' ? 'guided' : 'recog';
    case 'build':
      return 'guided';
    case 'type':
      return 'recall';
    case 'speak':
      return 'speak';
    default:
      return 'recog';
  }
}

/** Default "slow answer" threshold (ms) per step type; null = not timed. */
export function slowOf(s: Step): number | null {
  if (s.slowMs) return s.slowMs;
  switch (s.kind) {
    case 'choice':
      return s.mode === 'kana-read' || s.mode === 'kana-listen' ? 3000 : s.passage ? null : 6000;
    case 'build':
      return 15000;
    case 'type':
      return s.answers[0].trim().includes(' ') ? 25000 : 12000;
    default:
      return null;
  }
}
