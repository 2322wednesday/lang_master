// Building blocks of the Today screen (#/). Styles: src/styles/home.css (".td-*").
import type { MouseEvent } from 'react';
import type { Lang } from '../types/content';
import type { PlanBlock, PlanTask, TodayPlan } from '../engine/plan';
import { Icon, type IconName } from '../components/Icon';
import { LangPill, TargetText } from '../components/ui';
import { TIERS, XP } from '../lib/gamify';
import type { GoalTier } from '../types/state';
import { GoalRing } from './GoalRing';
import { MixedText } from './RichText';
import { LANG_KO, dimHint, type BackupReminder, type WeeklyCard } from './todayModel';

export type TaskTap = (e: MouseEvent<HTMLAnchorElement>, task: PlanTask, block: PlanBlock | undefined) => void;

const TASK_ICON: Record<PlanTask['kind'], IconName> = {
  review: 'repeat',
  kana: 'ja',
  lesson: 'book',
  deck: 'cards',
  checkpoint: 'flag',
};

// ---------------------------------------------------------------- header

export function StreakChips({ streak }: { streak: TodayPlan['streak'] }) {
  const lit = streak.doneToday;
  return (
    <div className="td-chips">
      <span
        className={`td-chip streak ${lit ? 'lit' : ''}`}
        role="img"
        aria-label={`연속 학습 ${streak.current}일${lit ? ', 오늘 학습 완료' : ''}`}
      >
        <Icon name="flame" size={20} />
        <span className="n">{streak.current}</span>
      </span>
      {streak.freezes > 0 && (
        <span className="td-chip freeze" role="img" aria-label={`연속 보호권 ${streak.freezes}개`}>
          <Icon name="shield" size={20} />
          <span className="n">{streak.freezes}</span>
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- goal card

export function GoalCard({
  plan,
  tier,
  next,
  onTask,
  block,
}: {
  plan: TodayPlan;
  tier: GoalTier;
  next: PlanTask | null;
  block: PlanBlock | undefined;
  onTask: TaskTap;
}) {
  const left = Math.max(0, plan.goal - plan.xp);
  return (
    <section className={`td-goal ${plan.goalMet ? 'met' : ''}`} aria-label="오늘의 목표">
      <GoalRing value={plan.xp} goal={plan.goal} />
      <div className="td-goal-text">
        <div className="td-goal-label">
          오늘 {plan.xp}/{plan.goal} XP
        </div>
        {plan.goalMet ? (
          <div className="td-goal-sub">
            <strong>오늘 목표 달성!</strong> 여기서 마무리해도 좋아요
          </div>
        ) : (
          <div className="td-goal-sub">
            목표까지 {left} XP · {TIERS[tier].label} {TIERS[tier].minutes}
          </div>
        )}
      </div>
      {next && !plan.goalMet && (
        <a href={next.href} className={`btn ${next.lang} block td-cta`} onClick={(e) => onTask(e, next, block)}>
          <Icon name={next.kind === 'review' ? 'play' : TASK_ICON[next.kind]} size={20} />
          <span className="td-cta-text">
            {LANG_KO[next.lang]} · <MixedText text={next.title} />
          </span>
        </a>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- notices

export function RepairCard({ repair }: { repair: NonNullable<TodayPlan['repair']> }) {
  const rounds = Math.min(2, repair.rounds);
  return (
    <section className="td-note streak" aria-label="연속 학습 되살리기">
      <span className="td-note-ic">
        <Icon name="flame" size={20} />
      </span>
      <div className="td-note-body">
        <div className="td-note-title">연속 학습 {repair.value}일 되살리기</div>
        <div className="td-note-sub">
          복습 {rounds}/2 · 레슨 {repair.lesson ? 1 : 0}/1 (이틀 안)
        </div>
        <div className="td-steps" aria-hidden="true">
          <span className={`td-step ${rounds >= 1 ? 'on' : ''}`}>{rounds >= 1 && <Icon name="check" size={12} />}복습 1</span>
          <span className={`td-step ${rounds >= 2 ? 'on' : ''}`}>{rounds >= 2 && <Icon name="check" size={12} />}복습 2</span>
          <span className={`td-step ${repair.lesson ? 'on' : ''}`}>{repair.lesson && <Icon name="check" size={12} />}레슨</span>
        </div>
      </div>
    </section>
  );
}

export function WeeklyReportCard({ card, onDismiss }: { card: WeeklyCard; onDismiss: () => void }) {
  return (
    <div className="td-note-wrap">
      <a href="#/report" className="td-note purple tap">
        <span className="td-note-ic">
          <Icon name="chart" size={20} />
        </span>
        <span className="td-note-body">
          <span className="td-note-title">지난주 리포트가 도착했어요</span>
          <span className="td-note-sub">
            {card.days}일 학습 · {card.xp.toLocaleString('ko-KR')} XP{card.minutes > 0 ? ` · ${card.minutes}분` : ''}
          </span>
        </span>
      </a>
      <button type="button" className="icon-btn td-note-x" aria-label="리포트 알림 닫기" onClick={onDismiss}>
        <Icon name="x" size={18} />
      </button>
    </div>
  );
}

export function BackupCard({ reminder, onOpen }: { reminder: BackupReminder; onOpen: (e: MouseEvent<HTMLAnchorElement>) => void }) {
  return (
    <a href="#/settings" className="td-note backup tap" onClick={onOpen}>
      <span className="td-note-ic">
        <Icon name="download" size={20} />
      </span>
      <span className="td-note-body">
        <span className="td-note-title">학습 기록을 백업해 두세요</span>
        <span className="td-note-sub">
          {reminder.daysSince == null ? '아직 백업한 적이 없어요' : `마지막 백업 ${reminder.daysSince}일 전`} · 설정 › 백업
        </span>
      </span>
      <Icon name="chev" size={20} />
    </a>
  );
}

/** The widget no longer hears from the app, and only the learner can mend it (설정 › 홈 화면 위젯). */
export function WidgetCard({ problem }: { problem: 'auth' | 'gone' }) {
  return (
    <a href="#/settings?section=widget" className="td-note backup tap">
      <span className="td-note-ic">
        <Icon name="refresh" size={20} />
      </span>
      <span className="td-note-body">
        <span className="td-note-title">위젯이 멈춰 있어요</span>
        <span className="td-note-sub">{problem === 'auth' ? 'GitHub 토큰을 다시 연결해 주세요' : '위젯 파일을 찾지 못했어요'} · 설정 › 홈 화면 위젯</span>
      </span>
      <Icon name="chev" size={20} />
    </a>
  );
}

// ---------------------------------------------------------------- language blocks

function TaskRow({ task, block, deckLeft, onTask }: { task: PlanTask; block: PlanBlock; deckLeft: number; onTask: TaskTap }) {
  const go = task.suggested && !task.done;
  const dim = !task.suggested && !task.done;
  const hint = dimHint(task, block, deckLeft);
  return (
    <a href={task.href} className={`td-task ${go ? 'go' : ''} ${dim ? 'dim' : ''} ${task.done ? 'done' : ''}`} onClick={(e) => onTask(e, task, block)}>
      <span className="td-task-ic" aria-hidden="true">
        <Icon name={task.done ? 'check' : TASK_ICON[task.kind]} size={20} />
      </span>
      <span className="td-task-body">
        <span className="td-task-title">
          <MixedText text={task.title} />
        </span>
        <span className="td-task-sub">
          <MixedText text={task.subtitle} />
        </span>
        {hint && (
          <span className="td-task-hint">
            <Icon name="info" size={14} />
            {hint}
          </span>
        )}
      </span>
      {task.done ? (
        <span className="pill ok td-task-end">
          <Icon name="check" size={14} /> 완료
        </span>
      ) : (
        <span className="td-task-end" aria-hidden="true">
          <Icon name="chev" size={20} />
        </span>
      )}
    </a>
  );
}

export function LangBlock({ block, deckLeft, hasContent, onTask }: { block: PlanBlock; deckLeft: number; hasContent: boolean; onTask: TaskTap }) {
  const allDone = block.tasks.length > 0 && block.tasks.every((t) => t.done);
  return (
    <section className={`td-block ${block.lang}`} aria-label={`${LANG_KO[block.lang]} 학습`}>
      <header className="td-block-head">
        <LangPill lang={block.lang} />
        <span className="td-block-due">{block.due > 0 ? `복습 ${block.due}` : '복습 없음'}</span>
        <span className="grow" />
        {allDone && (
          <span className="pill ok">
            <Icon name="check" size={14} /> 오늘 완료
          </span>
        )}
      </header>
      {block.catchUp && (
        <div className="td-catchup">
          <Icon name="clock" size={14} /> 따라잡기 모드 · 약 {block.catchUpDays}일
        </div>
      )}
      {block.tasks.length > 0 ? (
        block.tasks.map((t) => <TaskRow key={t.key} task={t} block={block} deckLeft={deckLeft} onTask={onTask} />)
      ) : (
        <a href={`#/learn/${block.lang}`} className="td-task td-empty-row">
          <span className="td-task-body">
            <span className="td-task-title">{hasContent ? '지금은 할 일이 없어요' : '콘텐츠를 준비 중이에요'}</span>
            <span className="td-task-sub">{LANG_KO[block.lang]} 경로 보기</span>
          </span>
          <span className="td-task-end" aria-hidden="true">
            <Icon name="chev" size={20} />
          </span>
        </a>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- bonus hint, shortcuts

export function BonusHint({ order, studied }: { order: Lang[]; studied: Set<Lang> }) {
  return (
    <div className="td-bonus">
      <Icon name="bolt" size={20} />
      <span className="td-bonus-text">두 언어 모두 학습하면 +{XP.bothLangs} XP</span>
      <span className="td-bonus-langs">
        {order.map((l) => (
          <span key={l} className={`td-bonus-l ${l} ${studied.has(l) ? 'on' : ''}`}>
            {studied.has(l) ? <Icon name="check" size={12} /> : null}
            {LANG_KO[l]}
            <span className="td-sr">{studied.has(l) ? ' 완료' : ' 아직'}</span>
          </span>
        ))}
      </span>
    </div>
  );
}

export function Shortcuts({ mistakes, leeches }: { mistakes: number; leeches: number }) {
  return (
    <nav className="td-shortcuts" aria-label="바로 가기">
      <a href="#/notes" className="td-sc">
        <span className="td-sc-top">
          <span className="td-sc-ic bad">
            <Icon name="list" size={20} />
          </span>
          <span className="td-sc-n">{mistakes}</span>
        </span>
        <span className="td-sc-label">오답 노트</span>
      </a>
      {leeches > 0 && (
        <a href="#/weak" className="td-sc">
          <span className="td-sc-top">
            <span className="td-sc-ic xp">
              <Icon name="brain" size={20} />
            </span>
            <span className="td-sc-n">{leeches}</span>
          </span>
          <span className="td-sc-label">약점 카드</span>
        </a>
      )}
      <a href="#/ai" className="td-sc">
        <span className="td-sc-top">
          <span className="td-sc-ic purple">
            <Icon name="sparkles" size={20} />
          </span>
        </span>
        <span className="td-sc-label">Claude와 연습</span>
      </a>
    </nav>
  );
}

// ---------------------------------------------------------------- first day

export function FirstDayHero({ startHref, enHref }: { startHref: string | null; enHref: string }) {
  return (
    <section className="td-hero" aria-label="첫날 시작하기">
      <div className="td-hero-glyphs" aria-hidden="true">
        <TargetText text="あ" lang="ja" className="td-hero-glyph ja" />
        <TargetText text="A" lang="en" className="td-hero-glyph en" />
      </div>
      <div className="td-hero-title">첫날이에요, 반가워요!</div>
      <p className="td-hero-sub">
        {startHref ? '히라가나 첫 레슨부터 가볍게 시작해요. 5분이면 충분해요.' : '일본어 콘텐츠를 준비 중이에요. 영어 단원부터 둘러보세요.'}
      </p>
      {startHref && (
        <a href={startHref} className="btn ja block">
          <Icon name="play" size={20} /> 첫 레슨 시작하기
        </a>
      )}
      <a href={enHref} className={`btn ${startHref ? 'ghost' : 'en'} block`}>
        <Icon name="en" size={20} /> 영어 첫 단원 보기
      </a>
    </section>
  );
}
