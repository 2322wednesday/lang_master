// Pure text helpers of the session player: prompt strings for the mistake log and Claude,
// Korean labels, answer audio, empty-state copy, streak lines and the "다음 학습" pick.
import type { Lang } from '../types/content';
import type { ChoiceMode, ChoiceStep, GradedStep, Session, SessionType, Step, TextLang } from '../engine/types';
import type { StreakEvent } from '../lib/gamify';
import type { PlanBlock, PlanTask, TodayPlan } from '../engine/plan';
import type { IconName } from '../components/Icon';
import { audioText, buildAnswerText, normKey } from '../engine/build';
import { silentKana } from '../engine/kana';
import { levenshtein, normalizeAnswer } from '../engine/grade';
import { plain } from '../lib/ruby';
import { listenVoice, textOf, type Line } from '../lib/spoken';

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

function cap(s: string, n = 220): string {
  const t = squash(s);
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

function isAudioMode(mode: ChoiceMode): boolean {
  return mode === 'listen' || mode === 'kana-listen';
}

/** Readable question of a step (mistake log, Claude prompts, checkpoint review). */
export function promptText(step: Step): string {
  switch (step.kind) {
    case 'choice': {
      const parts: string[] = [];
      const prompt = step.prompt ? plain(step.prompt) : '';
      if (step.situation) parts.push(`상황: ${step.situation}`);
      if (isAudioMode(step.mode) || step.hidePromptUntilAnswered) {
        const heard = step.transcript?.length ? step.transcript.map(plain).join(' ') : step.hidePromptUntilAnswered ? prompt : '';
        if (heard) parts.push(`(듣기) ${heard}`);
        if (prompt && !step.hidePromptUntilAnswered) parts.push(prompt);
      } else if (prompt) parts.push(prompt);
      if (step.quote) parts.push(plain(step.quote));
      if (step.sentence) parts.push(plain(step.sentence));
      if (!parts.length && step.instruction) parts.push(step.instruction);
      return cap(parts.join(' / '));
    }
    case 'build':
      return cap(step.listenOnly ? `(받아쓰기) ${plain(step.prompt)}` : plain(step.prompt));
    case 'type':
      return cap(step.sentence ? `${plain(step.sentence)} (${step.prompt})` : step.prompt);
    case 'speak':
      return cap(step.mode === 'recall' ? step.translation : plain(step.text));
    case 'match':
      return cap(step.pairs.map((p) => `${plain(p.left)} = ${plain(p.right)}`).join(', '));
    case 'intro':
      return cap(`${plain(step.item.text)} = ${step.item.meaning}`);
    case 'tip':
      return cap(step.grammar.title);
    case 'story':
      return cap(step.dialogue.title);
  }
}

const CHOICE_LABEL: Record<ChoiceMode, string> = {
  meaning: '뜻 고르기',
  reverse: '알맞은 표현 고르기',
  listen: '듣고 고르기',
  fill: '빈칸 고르기',
  respond: '알맞은 대답 고르기',
  fix: '자연스러운 문장 고르기',
  'kana-read': '가나 읽기',
  'kana-listen': '듣고 가나 고르기',
  'kanji-read': '한자 읽는 법 고르기',
  story: '대화 내용 문제',
  test: '객관식 문제',
};

/** Korean exercise-type label (Claude "문제 유형"). */
export function exerciseLabel(step: Step): string {
  switch (step.kind) {
    case 'choice':
      return CHOICE_LABEL[step.mode];
    case 'build':
      if (step.listenOnly) return '듣고 문장 배열하기';
      return step.key.startsWith('gen:kana-spell:') ? '가나 조각으로 단어 만들기' : '단어 배열로 문장 만들기';
    case 'type':
      return step.sentence ? '빈칸에 입력하기' : '영어로 입력하기';
    case 'speak':
      return step.mode === 'shadow' ? '듣고 따라 말하기' : '말하기 카드';
    case 'match':
      return '짝 맞추기';
    default:
      return '학습 카드';
  }
}

/** Extra context for Claude: translation, options, tiles (capped by the template). */
export function extraContext(step: GradedStep): string | undefined {
  const parts: string[] = [];
  if ((step.kind === 'choice' || step.kind === 'type' || step.kind === 'build') && step.translation && step.translation !== step.prompt) parts.push(`해석: ${step.translation}`);
  if (step.kind === 'choice' && step.choices.length) parts.push(`선택지: ${step.choices.map((c) => plain(c.text)).join(' / ')}`);
  if (step.kind === 'build' && step.bank.length) parts.push(`단어 조각: ${step.bank.map(plain).join(' / ')}`);
  return parts.length ? parts.join(' · ') : undefined;
}

/** The accepted answer as displayed (feedback sheet, checkpoint review). */
export function expectedDisplay(step: GradedStep): { text: string; lang: TextLang } | null {
  switch (step.kind) {
    case 'choice': {
      const c = step.choices[step.answer];
      return c ? { text: c.text, lang: c.lang } : null;
    }
    case 'build':
      return { text: buildAnswerText(step), lang: step.lang };
    case 'type':
      return { text: step.answers[0] ?? '', lang: step.lang };
    case 'speak':
      return { text: step.text, lang: step.lang };
    case 'match':
      return null;
  }
}

/** The prompt audio of a choice step; a listening exercise with several lines says who speaks each one. */
export function promptLines(step: Pick<ChoiceStep, 'audio' | 'voices'>): Line[] {
  const { audio = [], voices } = step;
  return audio.map((text, i): Line => (voices?.[i] ? { text, voice: listenVoice(voices[i]) } : text)).filter((l) => textOf(l).trim());
}

export interface AnswerSpeech {
  /** said one after another: usually one line, several when ▶ repeats a listening exercise */
  lines: Line[];
  lang: Lang;
  /** play automatically after a correct answer (false when it only repeats the prompt audio) */
  auto: boolean;
}

/** Audio of the correct answer (▶ in the feedback sheet; auto-played after a correct answer). None for っ / ー alone. */
export function answerSpeech(step: GradedStep): AnswerSpeech | null {
  const prompted = new Set(((step.kind === 'choice' || step.kind === 'build' ? step.audio : undefined) ?? []).map(normKey));
  const make = (raw: string | undefined, lang: Lang, auto = true): AnswerSpeech | null => {
    if (!raw) return null;
    const text = audioText(raw, lang);
    if (!text || (lang === 'ja' && silentKana(text))) return null;
    return { lines: [text], lang, auto: auto && !prompted.has(normKey(text)) };
  };
  switch (step.kind) {
    case 'choice': {
      const c = step.choices[step.answer];
      if (step.answerAudio) return make(step.answerAudio, step.lang);
      if (c && c.lang !== 'ko') return make(c.text, c.lang);
      if (step.audio?.length) return { lines: promptLines(step), lang: step.lang, auto: false };
      if (step.prompt && step.promptLang && step.promptLang !== 'ko') return make(step.prompt, step.promptLang, false);
      return null;
    }
    case 'build':
      return make(step.listenOnly ? (step.audio?.[0] ?? step.prompt) : buildAnswerText(step), step.lang);
    case 'type':
      return make(step.answerAudio ?? step.answers[0], step.lang);
    case 'speak':
      return make(step.say ?? step.text, step.lang, false);
    case 'match':
      return null;
  }
}

/** First-letter hint ("Fair enough" → "F___ e_____"), used when a type step has none. */
export function hintFor(answer: string): string {
  return answer
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0] + w.slice(1).replace(/[A-Za-z]/g, '_'))
    .join(' ');
}

/** The accepted answer closest to what was typed (feedback diff). */
export function closestAnswer(answers: readonly string[], input: string): string {
  const g = normalizeAnswer(input, 'en');
  let best = answers[0] ?? '';
  let bestD = Infinity;
  for (const a of answers) {
    const d = levenshtein(normalizeAnswer(a, 'en'), g);
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

// ---------------------------------------------------------------- session copy

export const SESSION_LABEL: Record<SessionType, string> = {
  lesson: '레슨',
  story: '이야기 레슨',
  unitReview: '단원 복습',
  kana: '가나 레슨',
  review: '복습',
  deck: '단어장',
  mistakes: '오답 복습',
  listening: '듣기 연습',
  speaking: '말하기 연습',
  checkpoint: '실력 점검',
  reteach: '약점 카드',
  practice: 'Claude 연습문제',
};

/** Sessions whose record is discarded when closed early (the rest can save what was done). */
export const DISCARD_ON_CLOSE = new Set<SessionType>(['lesson', 'story', 'kana', 'unitReview', 'checkpoint']);

/** Noun for the close confirmation: "그만하면 이번 {noun} 기록은 저장되지 않아요." */
export function sessionNoun(type: SessionType): string {
  if (type === 'checkpoint') return '점검';
  if (type === 'unitReview') return '단원 복습';
  return '레슨';
}

const RESULT_TITLE: Record<SessionType, string> = {
  lesson: '레슨 완료!',
  story: '레슨 완료!',
  kana: '레슨 완료!',
  unitReview: '단원 복습 완료!',
  review: '복습 완료!',
  deck: '단어 학습 완료!',
  mistakes: '오답 복습 완료!',
  listening: '듣기 연습 완료!',
  speaking: '말하기 연습 완료!',
  checkpoint: '점검 완료!',
  reteach: '다시 배우기 완료!',
  practice: '연습 완료!',
};

export function resultTitle(type: SessionType, partial: boolean): string {
  return partial ? '여기까지 저장했어요' : RESULT_TITLE[type];
}

export interface EmptyCopy {
  icon: IconName;
  title: string;
  body: string;
  action?: { label: string; href: string };
}

/** Friendly empty state when a session has nothing to do. */
export function emptyCopy(session: Session): EmptyCopy {
  switch (session.type) {
    case 'review':
      return { icon: 'checkCircle', title: '지금 복습할 항목이 없어요', body: '잊을 때쯤 다시 보여 드릴게요. 새 레슨을 해 보는 건 어때요?' };
    case 'mistakes':
      return { icon: 'checkCircle', title: '다시 풀 오답이 없어요', body: '틀린 문제가 생기면 여기에서 다시 풀 수 있어요.' };
    case 'reteach':
      return { icon: 'checkCircle', title: '다시 배울 약점 카드가 없어요', body: '자꾸 잊는 단어가 생기면 여기에 모여요.' };
    case 'listening':
    case 'speaking':
      return {
        icon: session.type === 'listening' ? 'headphones' : 'mic',
        title: `아직 ${session.type === 'listening' ? '듣기' : '말하기'} 연습할 단어가 없어요`,
        body: '레슨에서 배운 단어가 조금 익숙해지면 여기서 연습할 수 있어요.',
      };
    case 'practice':
      return {
        icon: 'sparkles',
        title: '아직 연습문제가 없어요',
        body: 'Claude에게 이 단원 문제를 만들어 달라고 해 보세요.',
        action: session.unitId ? { label: 'Claude 연습문제로 가기', href: `#/practice/${encodeURIComponent(session.unitId)}` } : undefined,
      };
    case 'deck':
      return {
        icon: 'cards',
        title: '지금 이 세트에서 할 단어가 없어요',
        body: '오늘 새 단어 목표를 채웠고 복습할 단어도 없어요.',
        action: session.deckSetId ? { label: '세트 보기', href: `#/deck/${encodeURIComponent(session.deckSetId)}` } : undefined,
      };
    default:
      return { icon: 'info', title: '풀 문제가 없어요', body: '잠시 후에 다시 열어 주세요.' };
  }
}

/** "4분 10초", "45초", "1시간 5분". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}초`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return m ? `${h}시간 ${m}분` : `${h}시간`;
  const r = s % 60;
  return r ? `${m}분 ${r}초` : `${m}분`;
}

/** Streak events in Korean (calm, no loss framing). */
export function streakEventText(ev: StreakEvent): { icon: IconName; text: string } {
  switch (ev.type) {
    case 'streak-started':
      return { icon: 'flame', text: '연속 1일째!' };
    case 'streak-extended':
      return { icon: 'flame', text: `연속 ${ev.value}일째!` };
    case 'freeze-used':
      return { icon: 'shield', text: ev.value > 1 ? `보호권 ${ev.value}개를 사용했어요` : '보호권을 사용했어요' };
    case 'freeze-earned':
      return { icon: 'shield', text: `보호권 +1 · 지금 ${ev.value}개` };
    case 'streak-reset':
      return { icon: 'refresh', text: `이틀 안에 복습 2번과 레슨 1번을 하면 ${ev.value}일 연속 기록을 되살릴 수 있어요` };
    case 'streak-repaired':
      return { icon: 'flame', text: `연속 기록을 되살렸어요 · ${ev.value}일째` };
  }
}

/** "다음 학습": the first unfinished task of today's plan, suggested ones first. */
export function pickNextTask(plan: TodayPlan): { task: PlanTask; block: PlanBlock } | null {
  const all = plan.blocks.flatMap((block) => block.tasks.map((task) => ({ task, block })));
  return all.find((x) => !x.task.done && x.task.suggested) ?? all.find((x) => !x.task.done) ?? null;
}
