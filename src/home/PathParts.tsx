// Building blocks of the learning path (#/learn/:lang). Styles: src/styles/learn.css (".lp-*").
import type { Lang, UnitMeta } from '../types/content';
import type { Progress } from '../types/state';
import { kanaLessonTitle, nextLessonOf, unitProgress, type KanaLessonState, type UnitStatus } from '../engine/plan';
import { Icon, type IconName } from '../components/Icon';
import { ProgressBar, TargetText } from '../components/ui';
import { MixedText } from './RichText';
import { BASIC_KANA_COUNT, STRAND_LABEL, type CheckpointView, type DeckCount } from './pathModel';
import type { Script } from './kanaGrid';

// ---------------------------------------------------------------- feature cards

export function KanaCard({ counts, next }: { counts: Record<Script, number>; next: KanaLessonState | null }) {
  const all = counts.hiragana >= BASIC_KANA_COUNT && counts.katakana >= BASIC_KANA_COUNT;
  return (
    <a href="#/kana" className="lp-feature">
      <span className="lp-feature-glyph" aria-hidden="true">
        <TargetText text="あ" lang="ja" />
      </span>
      <span className="lp-feature-body">
        <span className="lp-feature-title">가나</span>
        <span className="lp-stats">
          <span className="lp-stat">
            <span className="lp-stat-label">
              히라가나 <b>{counts.hiragana}</b>/{BASIC_KANA_COUNT}
            </span>
            <ProgressBar thin tone="ja" value={counts.hiragana} max={BASIC_KANA_COUNT} label="히라가나 진도" />
          </span>
          <span className="lp-stat">
            <span className="lp-stat-label">
              가타카나 <b>{counts.katakana}</b>/{BASIC_KANA_COUNT}
            </span>
            <ProgressBar thin tone="ja" value={counts.katakana} max={BASIC_KANA_COUNT} label="가타카나 진도" />
          </span>
        </span>
        <span className="lp-feature-sub">
          {next ? (
            <>
              다음: <MixedText text={kanaLessonTitle(next)} />
            </>
          ) : all ? (
            '기본 가나를 모두 익혔어요 · 차트로 복습해요'
          ) : (
            '글자 차트 · 가나 레슨 · 헷갈리기 쉬운 점'
          )}
        </span>
      </span>
      <Icon name="chev" size={20} />
    </a>
  );
}

function deckLine(label: string, d: DeckCount): string {
  if (d.total === 0) return `${label} 준비 중`;
  return `${label} ${d.done}/${d.total}`;
}

export function DeckCard({ toeic, c1 }: { toeic: DeckCount; c1: DeckCount }) {
  return (
    <a href="#/deck" className="lp-feature">
      <span className="lp-feature-glyph" aria-hidden="true">
        <Icon name="cards" size={28} />
      </span>
      <span className="lp-feature-body">
        <span className="lp-feature-title">단어장</span>
        <span className="lp-stats">
          <span className="lp-stat">
            <span className="lp-stat-label">{deckLine('TOEIC 850', toeic)}</span>
            <ProgressBar thin tone="en" value={toeic.done} max={toeic.total || 1} label="TOEIC 단어 진도" />
          </span>
          <span className="lp-stat">
            <span className="lp-stat-label">{deckLine('C1 어휘', c1)}</span>
            <ProgressBar thin tone="en" value={c1.done} max={c1.total || 1} label="C1 어휘 진도" />
          </span>
        </span>
        <span className="lp-feature-sub">말해보카처럼 문장 속에서 익히는 단어</span>
      </span>
      <Icon name="chev" size={20} />
    </a>
  );
}

// ---------------------------------------------------------------- unit node

const STRAND_ICON: Record<NonNullable<UnitMeta['strand']>, IconName> = { conversation: 'chat', academic: 'book', business: 'chart' };
const STATUS_TEXT: Record<UnitStatus, string> = { done: '완료', active: '진행 중', available: '시작 전', locked: '잠김', pending: '준비 중' };

function dotContent(status: UnitStatus, unit: UnitMeta, number: number) {
  if (status === 'done') return <Icon name="check" size={22} />;
  if (status === 'locked') return <Icon name="lock" size={20} />;
  if (status === 'pending') return <Icon name="clock" size={20} />;
  if (unit.lang === 'ja' && number > 0) return <span>{number}</span>;
  return <Icon name={unit.strand ? STRAND_ICON[unit.strand] : 'book'} size={20} />;
}

export function UnitNode({
  unit,
  number,
  status,
  current,
  progress,
  lockNote,
}: {
  unit: UnitMeta;
  /** 1-based unit number in its language (JA "3과"); 0 = none */
  number: number;
  status: UnitStatus;
  /** the unit the learner continues in (auto-scroll target) */
  current: boolean;
  progress: Progress;
  lockNote: string | null;
}) {
  const { done, total } = unitProgress(progress, unit);
  const nextId = status === 'active' || status === 'available' ? nextLessonOf(progress, unit) : null;
  const showGo = !!nextId && (current || status === 'active');
  const lang: Lang = unit.lang;
  return (
    <li className={`lp-node ${status} ${current ? 'current' : ''}`} data-current={current ? 'true' : undefined}>
      <span className="lp-dot" aria-hidden="true">
        {dotContent(status, unit, number)}
      </span>
      <div className="lp-card">
        <a className="lp-card-main" href={`#/unit/${unit.id}`}>
          <span className="lp-top">
            {unit.lang === 'ja' && number > 0 && <span className="lp-num">{number}과</span>}
            {unit.jlpt && <span className="pill ja">JLPT {unit.jlpt}</span>}
            {unit.strand && <span className="pill en">{STRAND_LABEL[unit.strand]}</span>}
            <span className="grow" />
            <span className={`lp-status ${status}`}>
              {status === 'done' && <Icon name="check" size={14} />}
              {status === 'locked' && <Icon name="lock" size={13} />}
              {STATUS_TEXT[status]}
            </span>
          </span>
          <span className="lp-title">
            <MixedText text={unit.title} />
          </span>
          {unit.canDo && (
            <span className="lp-cando">
              <MixedText text={unit.canDo} />
            </span>
          )}
          {status !== 'pending' && total > 0 && (
            <span className="lp-prog">
              <ProgressBar thin tone={lang} value={done} max={total} label={`${unit.title} 진도`} />
              <span>
                {done}/{total} 레슨
              </span>
            </span>
          )}
          {lockNote && (
            <span className="lp-lock-note">
              <Icon name="info" size={14} /> {lockNote}
            </span>
          )}
        </a>
        {showGo && nextId && (
          <a className={`btn ${lang} block lp-go`} href={`#/lesson/${nextId}`}>
            <Icon name="play" size={18} /> {done > 0 ? '이어서' : '시작하기'}
          </a>
        )}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- checkpoint node

export function CheckpointNode({ cp, unitNo }: { cp: CheckpointView; unitNo: number }) {
  const sub =
    cp.status === 'passed'
      ? `통과 · 최고 ${cp.best ?? 0}%`
      : cp.status === 'available'
        ? cp.attempts > 0
          ? `최고 ${cp.best ?? 0}% · 다시 도전할 수 있어요`
          : `JLPT ${cp.level} 실력 점검 · 도전할 수 있어요`
        : unitNo > 0
          ? `${unitNo}과까지 마치면 열려요`
          : '앞 단원을 마치면 열려요';
  const body = (
    <>
      <span className="lp-top">
        <span className="pill ja">JLPT {cp.level}</span>
        <span className="grow" />
        <span className={`lp-status ${cp.status === 'passed' ? 'done' : cp.status}`}>
          {cp.status === 'passed' && <Icon name="check" size={14} />}
          {cp.status === 'locked' && <Icon name="lock" size={13} />}
          {cp.status === 'passed' ? '통과' : cp.status === 'available' ? '도전 가능' : '잠김'}
        </span>
      </span>
      <span className="lp-title">
        <MixedText text={cp.title} />
      </span>
      <span className="lp-cando">{sub}</span>
    </>
  );
  return (
    <li className={`lp-node cp ${cp.status}`}>
      <span className="lp-dot" aria-hidden="true">
        <Icon name={cp.status === 'passed' ? 'trophy' : cp.status === 'locked' ? 'lock' : 'flag'} size={20} />
      </span>
      <div className="lp-card">
        {cp.status === 'locked' ? (
          <div className="lp-card-main" aria-disabled="true">
            {body}
          </div>
        ) : (
          <a className="lp-card-main" href={`#/test/${cp.id}`}>
            {body}
          </a>
        )}
      </div>
    </li>
  );
}
