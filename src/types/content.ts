// Lang Master — learning content model (single source of truth).
// Content JSON files under src/content/** must match these types; scripts/validate-content.mjs checks them.
//
// Japanese text fields may contain ruby markup: {漢字|かんじ}  → rendered as <ruby>漢字<rt>かんじ</rt></ruby>.
// Plain text = the base part; the kana reading = the reading part (see lib/ruby.ts).

export type Lang = 'en' | 'ja';
export type Register = 'casual' | 'neutral' | 'formal';
export type Strand = 'conversation' | 'academic' | 'business';
export type ItemKind = 'kana' | 'word' | 'expression' | 'kanji';
export type JlptLevel = 'N5' | 'N4';

/** An example sentence. */
export interface Example {
  /** Target-language sentence. JA may use {base|reading} ruby markup. */
  text: string;
  /** Korean translation. */
  translation: string;
  /** JA only: Korean pronunciation hint (only meaningful in units with showKoPron). */
  koPron?: string;
  /**
   * Word-bank tokens in the correct order. EN: tokens joined with spaces must equal the text
   * (ignoring final punctuation). JA: tokens concatenated must equal the text (ruby markup allowed inside tokens).
   */
  chunks?: string[];
}

/**
 * EN tap-to-gloss: the meaning of a word or phrase as used in one sentence (lib/glossMatch.ts places it).
 * A file's `glosses` maps each English sentence (exact text) to its entries, listed in sentence order.
 */
export interface GlossEntry {
  /**
   * The word(s) exactly as they appear in the sentence: one word ("exceeded"), a phrase ("sales team",
   * "on the fly"), or a phrase interrupted by other words, with " … " between its parts ("take … into account").
   * Entries never share a word.
   */
  text: string;
  /** Korean meaning in this sentence, in dictionary form and short: "넘어서다", "~을 고려하다", "영업팀". */
  ko: string;
  /** English dictionary form when it differs from `text`: "exceed", "expectation", "take A into account". */
  base?: string;
}

/** A learnable thing that enters spaced repetition. */
export interface Item {
  /** Globally unique id, e.g. "ja-u01-w03", "en-c01-e05", "en-d01-w12", "kana-あ". */
  id: string;
  lang: Lang;
  kind: ItemKind;
  /** Main form. JA may use ruby markup, e.g. "{水|みず}", "{食|た}べる". */
  text: string;
  /** Korean meaning(s), short. */
  meaning: string;
  /** JA: full kana reading of text (must match the ruby reading). */
  reading?: string;
  /** JA: Korean pronunciation hint, e.g. "미즈". */
  koPron?: string;
  /** Kana only: romaji, e.g. "shi". */
  romaji?: string;
  /** Part of speech, Korean label: 명사, 동사, い형용사, な형용사, 부사, 표현, 구동사, 관용구, ... */
  pos?: string;
  /** EN: register of the expression. */
  register?: Register;
  /** Korean usage / nuance note (1-3 sentences). */
  note?: string;
  examples: Example[];
  /** Kanji only: Korean hanja reading "물 수", on-yomi (katakana), kun-yomi (hiragana). */
  hanja?: string;
  on?: string[];
  kun?: string[];
  /** EN: Korean description of a situation where this expression fits ("상황 표현 완성"). */
  situation?: string;
  /** Text to speak instead of `text` (e.g. expanded abbreviations); defaults to text/reading. */
  ttsText?: string;
  /** Ids of items easily confused with this one. Generated questions never offer them as each other's distractors (either could look right). */
  confusables?: string[];
  /**
   * EN: common Korean-learner mistakes for this item: wrong sentence → natural sentence, with a Korean reason.
   * `rightKo` / `wrongKo` (short Korean, on every content pair — validate-content errors without them; the engine
   * just shows no line for a missing one): the lines under the two sentences of the generated ✗/✓ question once
   * answered — what the natural sentence says, and what the wrong one says or why it sounds off, like a fix
   * exercise's `choicesKo` (wrongKo "지금까지만 해도 수치가 괜찮아 보였어요. (뜻이 달라짐: 이제는 아니라는 뜻)").
   */
  avoid?: { wrong: string; right: string; why: string; rightKo?: string; wrongKo?: string }[];
  tags?: string[];
}

export interface GrammarPoint {
  id: string;
  /** e.g. "AはBです — A는 B입니다" */
  title: string;
  /** Korean explanation. Supports **bold** and line breaks. */
  explanation: string;
  examples: Example[];
}

// ---------------------------------------------------------------- authored exercises

interface ExerciseBase {
  id: string;
  /** Items this exercise practices (for SRS credit and mistake tracking). */
  itemIds?: string[];
  /**
   * Korean instruction shown above the prompt (e.g. "밑줄 친 말과 뜻이 가장 가까운 것을 고르세요").
   * Overrides the default line of the type and a checkpoint section's instructions. **bold** and ruby allowed.
   */
  instruction?: string;
  /** Korean explanation shown after answering. */
  explanation?: string;
}

/** Generic multiple choice. If promptAudio is set, the prompt is spoken (listening). */
export interface McqExercise extends ExerciseBase {
  type: 'mcq';
  prompt: string;
  promptAudio?: string;
  choices: string[];
  answer: number;
  /**
   * EN: Korean meaning of each choice (same order as choices), shown under every choice after answering:
   * a word or phrase → its meaning (with a short POS tag for word-form choices: "(부) 약, 대략"); a sentence →
   * what it actually says or how it comes across. "" for a choice that is already Korean.
   */
  choicesKo?: string[];
}

/** Sentence with one blank (written as "___"). */
export interface FillExercise extends ExerciseBase {
  type: 'fill';
  sentence: string;
  translation?: string;
  choices: string[];
  answer: number;
  /**
   * EN: Korean meaning of each choice (same order as choices), shown under every choice after answering:
   * a word or phrase → its meaning (with a short POS tag for word-form choices: "(부) 약, 대략"); a sentence →
   * what it actually says or how it comes across. "" for a choice that is already Korean.
   */
  choicesKo?: string[];
}

/** Choose the best response to what the other person says. */
export interface RespondExercise extends ExerciseBase {
  type: 'respond';
  /** Korean description of the situation. */
  situation: string;
  /** What the other person says (target language). */
  line: string;
  choices: string[];
  answer: number;
  /**
   * EN: Korean meaning of each choice (same order as choices), shown under every choice after answering:
   * a word or phrase → its meaning (with a short POS tag for word-form choices: "(부) 약, 대략"); a sentence →
   * what it actually says or how it comes across. "" for a choice that is already Korean.
   */
  choicesKo?: string[];
}

/** Build the target sentence from a word bank (Korean prompt). */
export interface BuildExercise extends ExerciseBase {
  type: 'build';
  /** Korean sentence to translate. */
  prompt: string;
  /** Correct chunk order. */
  answer: string[];
  /** Extra wrong chunks to add to the bank. */
  distractors: string[];
  /** Other accepted chunk orders. */
  alternatives?: string[][];
}

/** Pick the natural/correct version (Konglish, unnatural phrasing, particle errors...). */
export interface FixExercise extends ExerciseBase {
  type: 'fix';
  /** Korean instruction, e.g. "가장 자연스러운 표현은?" */
  prompt: string;
  /** Optional awkward sentence being corrected. */
  wrong?: string;
  choices: string[];
  answer: number;
  /**
   * EN: Korean meaning of each choice (same order as choices), shown under every choice after answering:
   * a word or phrase → its meaning (with a short POS tag for word-form choices: "(부) 약, 대략"); a sentence →
   * what it actually says or how it comes across. "" for a choice that is already Korean.
   */
  choicesKo?: string[];
}

/** JLPT ★ ordering: four pieces fill the blanks between before/after; ask which piece lands on ★. */
export interface OrderExercise extends ExerciseBase {
  type: 'order';
  before: string;
  after: string;
  /** The four pieces in the correct order. */
  pieces: string[];
  /** 0-3: position of ★ among the four blanks. */
  star: number;
  translation?: string;
}

/** Listening comprehension: speak `audio` (one or more lines), then ask. */
export interface ListenExercise extends ExerciseBase {
  type: 'listen';
  /** Lines to speak in order (target language). */
  audio: string[];
  /**
   * Two or more lines: who says each one, a woman ("f") or a man ("m"). Two people talking: different letters.
   * One person saying several sentences: the same letter each time, so the voice does not change halfway.
   */
  voices?: ('f' | 'm')[];
  question: string;
  choices: string[];
  answer: number;
  /**
   * EN: Korean meaning of each choice (same order as choices), shown under every choice after answering:
   * a word or phrase → its meaning (with a short POS tag for word-form choices: "(부) 약, 대략"); a sentence →
   * what it actually says or how it comes across. "" for a choice that is already Korean.
   */
  choicesKo?: string[];
}

export type Exercise =
  | McqExercise
  | FillExercise
  | RespondExercise
  | BuildExercise
  | FixExercise
  | OrderExercise
  | ListenExercise;

// ---------------------------------------------------------------- units, dialogues

export interface DialogueLine {
  /** Key into Dialogue.speakers. */
  speaker: string;
  text: string;
  translation: string;
  koPron?: string;
}

export interface Dialogue {
  id: string;
  title: string;
  /** Korean description of the situation. */
  setting: string;
  speakers: Record<string, { name: string; gender?: 'f' | 'm' }>;
  lines: DialogueLine[];
  /** Comprehension questions (mcq / listen / respond). */
  questions: Exercise[];
}

export interface LessonPlan {
  /** e.g. "ja-u01-l1" */
  id: string;
  title: string;
  /** Items introduced in this lesson (ids from UnitContent.items). */
  newItems: string[];
  /** Grammar points introduced (tip cards before exercises). */
  grammar?: string[];
  /** Authored exercises used in this lesson. */
  exercises?: string[];
  /** If set, this is a story lesson built around the dialogue. */
  dialogue?: string;
}

export interface Roleplay {
  title: string;
  /** Korean description of the scenario. */
  scenario: string;
  /** The learner's role. */
  myRole: string;
  /** Claude's role. */
  aiRole: string;
  /** What the learner should try to do/say. */
  goals: string[];
  /** Expressions from the unit to try in the role-play. */
  targetExpressions?: string[];
}

export interface UnitContent {
  id: string;
  lang: Lang;
  title: string;
  canDo: string;
  strand?: Strand;
  jlpt?: JlptLevel;
  /** JA: show 한글 발음 hints by default in this unit. */
  showKoPron?: boolean;
  /** Korean intro / culture note shown on the unit page. */
  intro?: string;
  items: Item[];
  grammar: GrammarPoint[];
  lessons: LessonPlan[];
  dialogues: Dialogue[];
  exercises: Exercise[];
  roleplay?: Roleplay;
  writing?: { title: string; task: string; tips?: string[] };
  /** EN: tap-to-gloss entries for every English sentence in this file (examples, dialogue lines, exercise sentences), keyed by the exact sentence text. */
  glosses?: Record<string, GlossEntry[]>;
}

// ---------------------------------------------------------------- kana, deck, checkpoints

export type KanaGroup = 'basic' | 'dakuten' | 'handakuten' | 'youon' | 'sokuon' | 'long' | 'extended';

export interface KanaChar {
  char: string;
  script: 'hiragana' | 'katakana';
  romaji: string;
  /** Korean approximation, e.g. "시". */
  koPron: string;
  /** Row label, e.g. "あ행", "か행". */
  row: string;
  group: KanaGroup;
  /** Short Korean memory hook. */
  mnemonic?: string;
  /** Easily confused characters. */
  confusables?: string[];
}

export interface KanaLesson {
  id: string;
  script: 'hiragana' | 'katakana';
  title: string;
  /** New characters in teaching order. More than 7 → the lesson is played in parts of ≈ 6, cut between rows (engine/kana.ts). */
  chars: string[];
  /** Practice words made only of kana taught so far. */
  words: { text: string; meaning: string; koPron: string }[];
  /** Korean tip shown as a card at the start of the lesson (every part). **bold** and ruby allowed. */
  notes?: string;
  /** Unit id after which this lesson unlocks ("" or undefined = from the start). */
  unlockAfterUnit?: string;
}

export interface KanaContent {
  chars: KanaChar[];
  lessons: KanaLesson[];
  pitfalls: { title: string; explanation: string; examples: string[] }[];
}

export interface DeckSet {
  /** "en-d01" (C1 vocabulary) or "en-t01" (TOEIC 850) */
  id: string;
  title: string;
  theme: string;
  items: Item[];
  /** Authored practice for the set, e.g. TOEIC Part 5-style blanks (word form, collocation, confusables). */
  exercises?: Exercise[];
  /** EN: tap-to-gloss entries for every English sentence in this file (examples, dialogue lines, exercise sentences), keyed by the exact sentence text. */
  glosses?: Record<string, GlossEntry[]>;
}

export interface CheckpointSection {
  title: string;
  kind: 'vocab' | 'grammar' | 'reading' | 'listening';
  /** Korean instructions. */
  instructions: string;
  /** Optional reading passage (target language) shared by the questions. */
  passage?: string;
  questions: Exercise[];
}

export interface CheckpointTest {
  id: string;
  title: string;
  level: JlptLevel;
  afterUnit: string;
  scope: string;
  /** Percent needed to pass. */
  passScore: number;
  sections: CheckpointSection[];
}

// ---------------------------------------------------------------- manifest (generated)

export interface UnitMeta {
  id: string;
  lang: Lang;
  title: string;
  canDo: string;
  strand?: Strand;
  jlpt?: JlptLevel;
  lessons: { id: string; title: string; story?: boolean }[];
  itemCount: number;
  /** Content not generated yet: shown on the path as "준비 중". */
  pending?: boolean;
}

export interface SectionMeta {
  id: string;
  title: string;
  description: string;
  units: UnitMeta[];
}

export interface CourseManifest {
  version: string;
  generatedAt: string;
  en: { sections: SectionMeta[]; deck: { id: string; title: string; theme: string; count: number; pending?: boolean }[] };
  ja: {
    sections: SectionMeta[];
    /** `chars`: number of new characters (a long lesson is played in parts of ≈ 6 — engine/kana.ts) */
    kanaLessons: { id: string; script: 'hiragana' | 'katakana'; title: string; unlockAfterUnit?: string; chars?: number }[];
    checkpoints: { id: string; title: string; level: JlptLevel; afterUnit: string }[];
  };
}
