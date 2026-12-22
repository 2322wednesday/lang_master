// Prompt templates for the Claude hand-off (docs/research/claude-handoff.md, "Prompt templates").
// Placeholders are {snake_case} and only that pattern is replaced, so the JSON braces in the
// practice template are left alone. Every value passes through cleanField (NFC, <> → ＜＞, caps).
import { cleanField, fitPrompt, MAX_URL_LEN_DEFAULT, type Fitted } from './handoff';
import type { Lang } from '../types/content';
import { useStore } from '../state/store';
import { manifest } from '../lib/content';

export type TemplateId = 'jaQuestion' | 'enExpression' | 'mistake' | 'mistakes' | 'jaRoleplay' | 'jaRoleplayVoice' | 'enRoleplay' | 'enRoleplayVoice' | 'practice' | 'mnemonic' | 'writing';

/** Field caps in code points. */
export const CAPS: Record<string, number> = {
  ja_text: 120,
  meaning_ko: 80,
  my_question: 200,
  example_sentence: 200,
  question: 300,
  my_answer: 200,
  correct_answer: 200,
  extra_context: 200,
  scenario: 200,
  scenario_ko: 200,
  partner_role: 60,
  my_role: 60,
  goal: 150,
  goal_ko: 150,
  target_expressions: 200,
  vocab_list: 400,
  grammar: 150,
  existing_examples: 200,
  unit_title: 40,
  expression: 80,
  can_do_ko: 120,
  difficulty: 60,
  mistake_list: 1400,
  item_text: 120,
  confused_with: 120,
  learner_profile: 300,
  learner_intro: 400,
  task: 300,
  my_text: 1500,
};

const SHRINK: Partial<Record<TemplateId, string[]>> = {
  mistake: ['extra_context', 'question'],
  mistakes: ['mistake_list'],
  jaRoleplay: ['target_expressions', 'goal_ko', 'scenario_ko'],
  jaRoleplayVoice: ['target_expressions', 'goal_ko', 'scenario_ko'],
  enRoleplay: ['target_expressions', 'goal', 'scenario'],
  enRoleplayVoice: ['target_expressions', 'goal', 'scenario'],
  practice: ['existing_examples', 'vocab_list', 'grammar'],
};

// ---------------------------------------------------------------- variants

/** Defaults (no personal details — the repo may be public). The learner can write their own in Settings (settings.profile). */
export const LEARNER_PROFILE: Record<Lang, string> = {
  ja: '한국어 모국어 화자, 일본어 초보(목표: 여행·일상 회화와 JLPT N5→N4). 한자에는 히라가나 읽기를 달아 줘.',
  en: '한국어 모국어 화자인 연구자, 영어 중상급(CEFR B2 정도), 목표는 C1(원어민 구어·학술·비즈니스)과 TOEIC 850+',
};
export const EN_INTRO_DEFAULT =
  '나는 한국어가 모국어인 연구자야. 영어는 중상급(CEFR B2 정도)이고, 원어민 구어 표현과 학술(논문·리뷰·학회 Q&A)·비즈니스(메일·회의·협상) 영어를 C1 수준으로 올리고 TOEIC 850+를 받는 게 목표야.';

/** The learner's own description from Settings, or the default. */
export function learnerProfile(lang: Lang): string {
  const own = useStore.getState().settings.profile?.[lang]?.trim();
  return own || LEARNER_PROFILE[lang];
}

/** English self-introduction line used by the EN templates. */
export function enIntro(): string {
  const own = useStore.getState().settings.profile?.en?.trim();
  return own ? `나는 이런 학습자야: ${own}. 원어민 구어 표현과 학술·비즈니스 영어를 C1 수준으로 올리고 TOEIC 850+를 받는 게 목표야.` : EN_INTRO_DEFAULT;
}

/** Japanese level line from progress: beginners → "완전 초보", later "JLPT N5/N4 범위 공부 중". */
export function jaLevel(): string {
  const s = useStore.getState();
  const units = manifest.ja.sections.flatMap((sec) => sec.units);
  const done = units.filter((u) => !u.pending && u.lessons.length > 0 && u.lessons.every((l) => (s.progress.lessons[l.id] ?? 0) > 0));
  if (done.length < 3) return '일본어 완전 초보야. 히라가나를 배우는 중이고, 목표는 여행·일상 회화와 JLPT N5야.';
  const last = done[done.length - 1];
  const level = last.jlpt === 'N4' ? 'N4' : 'N5';
  return `일본어 초급이야(JLPT ${level} 범위 공부 중, ${done.length}개 단원 완료). 목표는 여행·일상 회화와 JLPT ${level === 'N5' ? 'N5→N4' : 'N4'}야.`;
}
export const LANG_NAME: Record<Lang, string> = { ja: '일본어', en: '영어' };
const PRON_RULE = {
  on: '그 옆에 한글 발음도 적어 줘. 예) すみません(스미마셍)',
  off: '한글 발음은 적지 마(내가 따로 요청할 때만).',
};
const LINE_FORMAT = {
  on: '①일본어(한자 뒤 괄호에 읽기, 예: 水(みず)) ②한글 발음 ③한국어 뜻',
  off: '①일본어(한자 뒤 괄호에 읽기, 예: 水(みず)) ②한국어 뜻',
};
const EXAMPLE_RULE: Record<Lang, string> = { ja: '읽기와 한국어 뜻 포함, N5 수준', en: '한국어 뜻 포함, 실제로 자연스러운 문장' };
const LANG_RULE: Record<Lang, string> = {
  ja: '일본어 문장에는 reading(전체 히라가나 읽기) 필드를 넣고, 한자는 N5 범위만 써 줘.',
  en: '원어민이 실제로 쓰는 자연스러운 문장으로 쓰고, 항목마다 register(casual/neutral/formal) 필드를 넣어 줘. mcq에는 choices_ko(선택지마다 짧은 한국어 뜻, choices와 같은 순서) 필드도 넣어 줘.',
};
export const DEFAULT_QUESTION = '특별한 질문은 없어. 핵심 위주로 알려 줘.';
export const DIFFICULTY = {
  easy: '쉬움: 친절하고 천천히',
  normal: '보통: 정중하지만 날카로운 질문 1~2개',
  hard: '어려움: 회의적인 상대처럼 강하게 반론',
} as const;
export type Difficulty = keyof typeof DIFFICULTY;

// ---------------------------------------------------------------- templates

const T: Record<TemplateId, string> = {
  jaQuestion: `[Lang Master · 일본어 질문]
나는 한국어가 모국어인 학습자야. {ja_level} 지금 단원: {unit_title}
아래 일본어를 초보 눈높이에 맞춰 한국어로 설명해 줘.

일본어: 「{ja_text}」
앱의 뜻풀이: {meaning_ko}
내 질문: {my_question}

답변 형식(전체 15줄 이내):
1. 읽기: 한자마다 괄호로 히라가나 읽기를 달아 줘. 예) 水(みず) {pron_rule}
2. 뜻: 자연스러운 한국어 번역, 그리고 단어·조사별 뜻
3. 쓰임: 언제, 누구에게 쓰는지와 공손함 정도(반말/정중체)
4. 예문 2개: N5 수준 단어로, 읽기와 한국어 뜻 포함
5. 한국어 화자가 헷갈리기 쉬운 점 1가지
6. 확인 문제 1개(정답은 내가 답한 뒤에 알려 줘)
문법 용어는 쉬운 말로 풀어 주고, 이어지는 질문에도 같은 수준으로 답해 줘.`,

  enExpression: `[Lang Master · 영어 표현 질문]
{learner_intro}

표현: "{expression}"
앱 예문: "{example_sentence}"
내 질문: {my_question}

설명은 한국어로, 예시는 영어로(전체 20줄 이내):
1. 핵심 뉘앙스: 한국어 직역과 다른 점
2. 격식: casual / neutral / formal 중 어디인지, 쓰면 어색한 상황
3. 자주 함께 쓰는 단어(연어)와 문형
4. 대안 3개: 더 캐주얼 / 비슷한 / 더 격식, 각각 차이 한 줄
5. 예문 3개: 일상 대화, 연구(논문·학회), 업무(메일·회의) 각 1개
6. 한국인이 자주 하는 실수 1~2개 (✗ → ✓)
7. 요즘 원어민이 실제로 쓰는지: 낡았거나 어색하면 솔직히 말해 줘
마지막에 이 표현을 직접 써 보게 하는 짧은 질문 1개를 내 주고, 내 답을 교정해 줘.`,

  mistake: `[Lang Master · 오답 해설]
학습자: {learner_profile}
언어·단원: {lang_name} · {unit_title}
문제 유형: {exercise_type}
문제: {question}
내 답: {my_answer}
정답: {correct_answer}
{extra_context}

내가 왜 틀렸는지 한국어로 짧고 정확하게 설명해 줘.
1. 판정: 틀린 이유 한 줄. 내 답도 문맥상 맞거나 거의 맞다면 그렇다고 말해 줘(앱 채점이 좁을 수 있어).
2. 규칙: 관련 문법·어휘 규칙을 쉬운 말로 2~3줄
3. 비교: 내 답과 정답이 뜻·뉘앙스에서 어떻게 다른지
4. 정답 패턴 예문 2개({example_rule})
5. 다음에 안 틀리는 요령 한 줄
6. 같은 유형 확인 문제 1개(정답은 내가 답한 뒤에 알려 줘)`,

  mistakes: `[Lang Master · 오늘의 오답 한꺼번에 해설]
학습자: {learner_profile}
언어: {lang_name}

{mistake_list}

각 문제마다 한국어로 짧게(문제당 3~4줄) 설명해 줘:
1. 판정: 틀린 이유 한 줄. 내 답도 맞거나 거의 맞다면 그렇다고 말해 줘(앱 채점이 좁을 수 있어).
2. 규칙이나 뉘앙스 차이 1~2줄
3. 정답 패턴 예문 1개({example_rule})
마지막에 전체에서 반복되는 약점 1가지와 연습 요령 한 줄을 정리해 줘.`,

  jaRoleplay: `[Lang Master · 일본어 회화 연습]
나는 한국어가 모국어인 학습자야. {ja_level} 지금까지 배운 단원: {unit_title}. 아래 상황으로 롤플레이를 해 줘.

상황: {scenario_ko}
너: {partner_role} / 나: {my_role}
목표: {goal_ko}
써 보고 싶은 표현: {target_expressions}

규칙:
- 한 번에 한 턴만 말하고 내 대답을 기다려 줘. 네 대사는 1~2문장, N5 수준 단어와 정중체(です・ます)만 써 줘.
- 네 대사는 이렇게 표시해 줘: {line_format}
- 그 아래에 내가 할 수 있는 대답 힌트 2개(일본어·읽기·뜻)를 줘.
- 내 일본어에 실수가 있으면 다음 대사 전에 한국어로 짧고 부드럽게 고쳐 줘(✗→✓, 이유 한 줄). 내가 한국어로 쓰면 일본어로는 어떻게 말하는지 알려 줘.
- 내가 '끝'이라고 하면 멈추고 한국어로 정리해 줘: 잘한 점, 고칠 점 3개, 오늘의 표현 5개(읽기·뜻).
첫 대사로 시작해 줘.`,

  jaRoleplayVoice: `[Lang Master · 일본어 회화 연습]
나는 한국어가 모국어인 학습자야. {ja_level} 지금까지 배운 단원: {unit_title}. 아래 상황으로 롤플레이를 해 줘.

상황: {scenario_ko}
너: {partner_role} / 나: {my_role}
목표: {goal_ko}
써 보고 싶은 표현: {target_expressions}

규칙(음성 모드로 연습할 거야):
- 일본어로만, 천천히, 한 번에 짧은 1문장만 말하고 내 대답을 기다려 줘. N5 수준 단어와 정중체(です・ます)만.
- 내가 못 알아들은 것 같으면 더 쉬운 말로 한 번 더 말해 줘. 내가 한국어로 말하면 그 말을 일본어로 어떻게 하는지 천천히 말해 줘.
- 대화 중에는 교정하지 마. 내가 음성 모드를 끝내고 '피드백'이라고 입력하면 한국어 텍스트로 정리해 줘: 잘한 점, 고칠 점 3개, 오늘의 표현 5개(한자 읽기·뜻 포함).
지금은 텍스트로 첫 대사만 보여 줘. 내가 음성 모드를 켜면 이어서 말해 줘.`,

  enRoleplay: `[Lang Master · 영어 롤플레이]
{learner_intro} 아래 상황으로 영어 롤플레이를 해 줘.

상황: {scenario}
너: {partner_role} / 나: {my_role}
내 목표: {goal}
연습할 표현: {target_expressions}

규칙:
- 끝까지 역할을 유지하고 영어로만 말해 줘. 한 턴에 2~4문장만 말하고 내 대답을 기다려.
- 실제 {partner_role}처럼 후속 질문과 반론을 해 줘. 난이도: {difficulty}
- 진행 중에는 교정하지 말고 기록만 해 둬. 내 말이 이해되지 않을 때만 되물어 줘.
- 내가 "hint"라고 쓰면 자연스러운 대답 2개(neutral/formal)를 보여 줘.
- 내가 "END"라고 쓰면 멈추고 한국어로 피드백해 줘:
  1) 잘한 점 2개
  2) 고칠 문장 3~5개: 내 문장 → 더 자연스러운 문장(이유 한 줄)
  3) 이 상황에서 쓰기 좋은 표현 5개(뜻 포함)
  4) 5점 만점 점수(유창성·정확성·격식·대응 전략)와 다음 연습 과제 1개
첫 대사로 시작해 줘.`,

  enRoleplayVoice: `[Lang Master · 영어 롤플레이]
{learner_intro} 아래 상황으로 영어 롤플레이를 해 줘.

상황: {scenario}
너: {partner_role} / 나: {my_role}
내 목표: {goal}
연습할 표현: {target_expressions}

규칙:
- 끝까지 역할을 유지하고 영어로만 말해 줘. 한 턴에 2~4문장만 말하고 내 대답을 기다려.
- 실제 {partner_role}처럼 후속 질문과 반론을 해 줘. 난이도: {difficulty}
- 진행 중에는 교정하지 말고 기록만 해 둬. 내 말이 이해되지 않을 때만 되물어 줘.
- 내가 "hint"라고 쓰면 자연스러운 대답 2개(neutral/formal)를 보여 줘.
- 내가 "END"라고 쓰면 멈추고 한국어로 피드백해 줘:
  1) 잘한 점 2개
  2) 고칠 문장 3~5개: 내 문장 → 더 자연스러운 문장(이유 한 줄)
  3) 이 상황에서 쓰기 좋은 표현 5개(뜻 포함)
  4) 5점 만점 점수(유창성·정확성·격식·대응 전략)와 다음 연습 과제 1개
- 음성 모드로 할 거야: 한 턴은 2~3문장으로 짧게. END 피드백은 내가 음성 모드를 끝내고 'END'라고 입력하면 텍스트로 줘.
첫 대사로 시작해 줘.`,

  practice: `[Lang Master · 연습문제 만들기]
학습자: {learner_profile}
단원: {unit_id} {unit_title} (언어: {lang})
단원 목표: {can_do_ko}
어휘·표현: {vocab_list}
문법·포인트: {grammar}

이 단원용 새 연습문제 {count}개를 만들어 줘.
- 유형은 mcq(4지선다), cloze(빈칸), order(어순 배열), translate(한국어→{lang_name})를 골고루.
- 위 어휘와 이전 단원 수준만 쓰고, 다음 예문과 겹치지 않게: {existing_examples}
- 정답은 하나만 되게, 오답 선택지는 그럴듯하게. 다른 정답도 맞으면 accept에 넣어 줘.
- mcq의 answer는 choices의 번호(0부터), order의 tokens는 섞은 순서로.
- {lang_rule}
- explain_ko는 한국어 1~2문장.

출력은 아래 형식의 json 코드 블록 하나만(앞뒤 설명 없이). id는 {unit_id}-ai01부터:
{"schema":"langmaster.practice.v1","lang":"{lang}","unit_id":"{unit_id}","source":"claude-chat","items":[
{"id":"","type":"mcq","prompt_ko":"","question":"","choices":["","","",""],"answer":0,"explain_ko":""},
{"id":"","type":"cloze","prompt_ko":"","sentence":"빈칸은 ___","answer":"","accept":[],"explain_ko":""},
{"id":"","type":"order","prompt_ko":"","tokens":[],"answer":"","explain_ko":""},
{"id":"","type":"translate","prompt_ko":"","source_ko":"","answer":"","accept":[],"explain_ko":""}]}`,

  mnemonic: `[Lang Master · 기억법 부탁]
학습자: {learner_profile}
자꾸 잊어버리는 {lang_name} 항목이 있어.
항목: {item_text}
뜻: {meaning_ko}
자주 헷갈리는 것: {confused_with}

한국어로 짧게(10줄 이내) 도와줘:
1. 기억에 남는 연상법 2개(한국어 소리·한자·이미지 활용, 억지스럽지 않게)
2. 헷갈리는 것과 구별하는 요령 한 줄
3. 이 항목이 들어간 짧고 쉬운 예문 2개({example_rule})
4. 내가 바로 답해 볼 확인 문제 1개(정답은 내가 답한 뒤에 알려 줘)`,

  writing: `[Lang Master · 영어 첨삭]
학습자: {learner_profile}
과제: {task}
내 글:
{my_text}

한국어로 첨삭해 줘(전체 25줄 이내):
1. 전체 인상 한 줄: 목적과 격식(교수·동료·고객 등 상대)에 맞는지
2. 고칠 문장 3~6개: 내 문장 → 고친 문장(이유 한 줄)
3. 더 자연스러운 전체 버전(영어, 비슷한 길이)
4. 이 과제에 쓰기 좋은 표현 5개(뜻 포함)
5. 5점 만점 점수(내용·구성·정확성·격식)와 다음에 신경 쓸 점 1개`,
};

/** Replaces {snake_case} placeholders only. Unknown placeholders become ''. */
export function render(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{([a-z_]+)\}/g, (_, k: string) => vars[k] ?? '');
}

export function templateText(id: TemplateId): string {
  return T[id];
}

/** Placeholders a template uses. */
export function placeholders(id: TemplateId): string[] {
  return [...new Set([...T[id].matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]))];
}

function cap(fields: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = CAPS[k] ? cleanField(v, CAPS[k]) : (v ?? '').normalize('NFC');
  return out;
}

export function fit(id: TemplateId, fields: Record<string, string | undefined>, maxUrlLen = MAX_URL_LEN_DEFAULT): Fitted {
  return fitPrompt((v) => render(T[id], v), cap(fields), SHRINK[id] ?? [], maxUrlLen);
}

// ---------------------------------------------------------------- builders used by screens

export interface JaQuestion {
  unitTitle: string;
  jaText: string;
  meaningKo: string;
  myQuestion?: string;
  showKoPron: boolean;
}
export function jaQuestion(q: JaQuestion, maxUrlLen?: number): Fitted {
  return fit(
    'jaQuestion',
    {
      ja_level: jaLevel(),
      unit_title: q.unitTitle,
      ja_text: q.jaText,
      meaning_ko: q.meaningKo,
      my_question: q.myQuestion?.trim() || DEFAULT_QUESTION,
      pron_rule: q.showKoPron ? PRON_RULE.on : PRON_RULE.off,
    },
    maxUrlLen,
  );
}

export interface EnQuestion {
  expression: string;
  exampleSentence: string;
  myQuestion?: string;
}
export function enQuestion(q: EnQuestion, maxUrlLen?: number): Fitted {
  return fit('enExpression', { learner_intro: enIntro(), expression: q.expression, example_sentence: q.exampleSentence, my_question: q.myQuestion?.trim() || DEFAULT_QUESTION }, maxUrlLen);
}

export interface MistakeQ {
  lang: Lang;
  unitTitle: string;
  exerciseType: string;
  question: string;
  myAnswer: string;
  correctAnswer: string;
  extraContext?: string;
}
export function mistakeQuestion(q: MistakeQ, maxUrlLen?: number): Fitted {
  return fit(
    'mistake',
    {
      learner_profile: learnerProfile(q.lang),
      lang_name: LANG_NAME[q.lang],
      unit_title: q.unitTitle,
      exercise_type: q.exerciseType,
      question: q.question,
      my_answer: q.myAnswer || '(모름)',
      correct_answer: q.correctAnswer,
      extra_context: q.extraContext ? `참고: ${q.extraContext}` : '',
      example_rule: EXAMPLE_RULE[q.lang],
    },
    maxUrlLen,
  );
}

/** Up to 5 mistakes of one language in one prompt ("오늘의 오답 한꺼번에 해설"). */
export function mistakesQuestion(lang: Lang, list: { question: string; myAnswer: string; correctAnswer: string }[], maxUrlLen?: number): Fitted {
  const lines = list
    .slice(0, 5)
    .map((m, i) => `${i + 1}) 문제: ${cleanField(m.question, 160)}\n   내 답: ${cleanField(m.myAnswer || '(모름)', 120)}\n   정답: ${cleanField(m.correctAnswer, 120)}`)
    .join('\n');
  return fit('mistakes', { learner_profile: learnerProfile(lang), lang_name: LANG_NAME[lang], mistake_list: lines, example_rule: EXAMPLE_RULE[lang] }, maxUrlLen);
}

export interface JaRoleplay {
  unitTitle: string;
  scenarioKo: string;
  partnerRole: string;
  myRole: string;
  goalKo: string;
  targetExpressions: string;
  showKoPron: boolean;
  voice?: boolean;
}
export function jaRoleplay(r: JaRoleplay, maxUrlLen?: number): Fitted {
  return fit(
    r.voice ? 'jaRoleplayVoice' : 'jaRoleplay',
    {
      ja_level: jaLevel(),
      unit_title: r.unitTitle,
      scenario_ko: r.scenarioKo,
      partner_role: r.partnerRole,
      my_role: r.myRole,
      goal_ko: r.goalKo,
      target_expressions: r.targetExpressions,
      line_format: r.showKoPron ? LINE_FORMAT.on : LINE_FORMAT.off,
    },
    maxUrlLen,
  );
}

export interface EnRoleplay {
  scenario: string;
  partnerRole: string;
  myRole: string;
  goal: string;
  targetExpressions: string;
  difficulty: Difficulty;
  voice?: boolean;
}
export function enRoleplay(r: EnRoleplay, maxUrlLen?: number): Fitted {
  return fit(
    r.voice ? 'enRoleplayVoice' : 'enRoleplay',
    {
      learner_intro: enIntro(),
      scenario: r.scenario,
      partner_role: r.partnerRole,
      my_role: r.myRole,
      goal: r.goal,
      target_expressions: r.targetExpressions,
      difficulty: DIFFICULTY[r.difficulty],
    },
    maxUrlLen,
  );
}

export interface PracticeReq {
  lang: Lang;
  unitId: string;
  unitTitle: string;
  canDoKo: string;
  vocabList: string;
  grammar: string;
  existingExamples: string;
  count?: number;
}
export function practiceRequest(p: PracticeReq, maxUrlLen?: number): Fitted {
  return fit(
    'practice',
    {
      learner_profile: learnerProfile(p.lang),
      unit_id: p.unitId,
      unit_title: p.unitTitle,
      lang: p.lang,
      lang_name: LANG_NAME[p.lang],
      can_do_ko: p.canDoKo,
      vocab_list: p.vocabList,
      grammar: p.grammar,
      existing_examples: p.existingExamples,
      count: String(p.count ?? (p.lang === 'ja' ? 10 : 8)),
      lang_rule: LANG_RULE[p.lang],
    },
    maxUrlLen,
  );
}

export function mnemonicRequest(m: { lang: Lang; itemText: string; meaningKo: string; confusedWith?: string }, maxUrlLen?: number): Fitted {
  return fit(
    'mnemonic',
    {
      learner_profile: learnerProfile(m.lang),
      lang_name: LANG_NAME[m.lang],
      item_text: m.itemText,
      meaning_ko: m.meaningKo,
      confused_with: m.confusedWith || '없음',
      example_rule: EXAMPLE_RULE[m.lang],
    },
    maxUrlLen,
  );
}

/** EN writing task correction (unit "writing" task). */
export function writingReview(w: { task: string; myText: string }, maxUrlLen?: number): Fitted {
  return fit('writing', { learner_profile: learnerProfile('en'), task: w.task, my_text: w.myText }, maxUrlLen);
}

/** Text the learner sends to Claude Code together with pasted practice JSON. */
export function claudeCodePracticeNote(unitId: string): string {
  return `아래 JSON(langmaster.practice.v1)을 ${unitId} 연습문제로 추가해 줘. scripts/validate-practice.mjs로 검증하고, 정답이 여러 개 가능하거나 단원 범위(어휘·한자·문법)를 벗어난 문항은 고치거나 빼 줘. 바뀐 점을 요약하고 커밋해 줘.`;
}
