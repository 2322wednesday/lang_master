// Building blocks of the unit page (#/unit/:unitId). Styles: src/styles/learn.css (".un-*", ".ls-*").
// EN example sentences and dialogue lines are tap-to-gloss.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Dialogue, Example, GrammarPoint, Item, Lang, UnitContent } from '../types/content';
import type { CardState, Progress } from '../types/state';
import { lessonDone } from '../engine/plan';
import { link } from '../lib/router';
import { dialogueLines } from '../lib/spoken';
import { speakLines, stopSpeaking } from '../lib/tts';
import { useStore } from '../state/store';
import { writingReview } from '../ai/templates';
import { AskClaudeLink } from '../components/AskClaude';
import { AudioButton, StrengthDot, confirmSheet, unlockAllAudio } from '../components/common';
import { Icon, type IconName } from '../components/Icon';
import { TargetText } from '../components/ui';
import { MixedText, RichText } from './RichText';
import { useStoredText } from './hooks';

export type KoMode = 'show' | 'tap' | 'hide';

// ---------------------------------------------------------------- 한글 발음

/** 한글 발음: shown, tap-to-reveal ('auto' outside showKoPron units) or hidden ('never'). */
export function KoPron({ text, mode }: { text?: string; mode: KoMode }) {
  const [open, setOpen] = useState(false);
  if (!text || mode === 'hide') return null;
  if (mode === 'show' || open) return <span className="un-kopron">{text}</span>;
  return (
    <button type="button" className="un-kopron-btn" onClick={() => setOpen(true)} aria-label="한글 발음 보기">
      <span>발음</span>
    </button>
  );
}

// ---------------------------------------------------------------- lessons

/** "새 표현 3개 · 문법", "문법", or "배운 표현 연습" for a lesson without new items. */
function lessonSummary(newItems: number, grammar: boolean): string {
  if (newItems > 0) return `새 표현 ${newItems}개${grammar ? ' · 문법' : ''}`;
  return grammar ? '문법 익히기' : '배운 표현 연습';
}

export function LessonRow({ href, className, no, title, sub, end }: { href: string | null; className: string; no: ReactNode; title: ReactNode; sub: ReactNode; end: ReactNode }) {
  const inner = (
    <>
      <span className="ls-no" aria-hidden="true">
        {no}
      </span>
      <span className="ls-body">
        <span className="ls-title">{title}</span>
        <span className="ls-sub">{sub}</span>
      </span>
      <span className="ls-end">{end}</span>
    </>
  );
  return href ? (
    <a href={href} className={`ls-row ${className}`}>
      {inner}
    </a>
  ) : (
    <div className={`ls-row ${className}`} aria-disabled="true">
      {inner}
    </div>
  );
}

export function LessonList({ unit, progress, locked }: { unit: UnitContent; progress: Progress; locked: boolean }) {
  let nextShown = false;
  return (
    <ol className="ls-list" aria-label="레슨">
      {unit.lessons.map((l, i) => {
        const done = lessonDone(progress, l.id);
        const unlocked = !locked && unit.lessons.slice(0, i).every((p) => lessonDone(progress, p.id));
        const next = !done && unlocked && !nextShown;
        if (next) nextShown = true;
        const story = !!l.dialogue;
        const sub = story ? '대화를 듣고 이해해요' : lessonSummary(l.newItems.length, !!l.grammar?.length);
        const state = done ? 'done' : next ? 'next' : unlocked ? 'open' : 'locked';
        return (
          <li key={l.id}>
            <LessonRow
              href={done || unlocked ? `#/lesson/${l.id}` : null}
              className={state}
              no={done ? <Icon name="check" size={18} /> : !unlocked ? <Icon name="lock" size={16} /> : i + 1}
              title={
                <>
                  <MixedText text={l.title} />
                  {story && <span className="pill purple ls-tag">대화</span>}
                </>
              }
              sub={sub}
              end={
                done ? (
                  <span className="ls-state">다시 하기</span>
                ) : next ? (
                  <span className="ls-go">시작</span>
                ) : !unlocked ? (
                  <span className="ls-state">잠김</span>
                ) : (
                  <Icon name="chev" size={20} />
                )
              }
            />
          </li>
        );
      })}
    </ol>
  );
}

export function UnitReviewRow({ unitId, allDone, reviewedAt }: { unitId: string; allDone: boolean; reviewedAt?: number }) {
  return (
    <LessonRow
      href={allDone ? `#/unit-review/${unitId}` : null}
      className={`review ${reviewedAt ? 'done' : allDone ? 'next' : 'locked'}`}
      no={reviewedAt ? <Icon name="check" size={18} /> : <Icon name={allDone ? 'repeat' : 'lock'} size={17} />}
      title="단원 복습"
      sub={allDone ? '배운 단어·표현을 섞어서 다시 풀어요' : '레슨을 모두 마치면 열려요'}
      end={reviewedAt ? <span className="ls-state">다시 하기</span> : allDone ? <span className="ls-go">시작</span> : <span className="ls-state">잠김</span>}
    />
  );
}

// ---------------------------------------------------------------- guidebook

function GuideSection({ icon, title, count, children }: { icon: IconName; title: string; count: number; children: ReactNode }) {
  return (
    <details className="un-guide">
      <summary>
        <span className="un-guide-ic" aria-hidden="true">
          <Icon name={icon} size={20} />
        </span>
        <span className="un-guide-title">{title}</span>
        <span className="un-guide-n">{count}</span>
        <span className="un-guide-chev" aria-hidden="true">
          <Icon name="down" size={20} />
        </span>
      </summary>
      <div className="un-guide-body">{children}</div>
    </details>
  );
}

function ExampleRow({ ex, lang, ko }: { ex: Example; lang: Lang; ko: KoMode }) {
  return (
    <div className="un-ex">
      <div className="un-ex-main">
        <TargetText text={ex.text} lang={lang} className="un-ex-text" gloss />
        <KoPron text={ex.koPron} mode={ko} />
        <span className="un-ex-tr">{ex.translation}</span>
      </div>
      <AudioButton text={ex.text} lang={lang} />
    </div>
  );
}

function GrammarView({ g, lang, ko }: { g: GrammarPoint; lang: Lang; ko: KoMode }) {
  return (
    <article className="un-gp">
      <h4 className="un-gp-title">
        <MixedText text={g.title} />
      </h4>
      <p className="un-gp-exp">
        <RichText text={g.explanation} />
      </p>
      {g.examples.length > 0 && (
        <div className="un-ex-list">
          {g.examples.map((ex, i) => (
            <ExampleRow key={i} ex={ex} lang={lang} ko={ko} />
          ))}
        </div>
      )}
    </article>
  );
}

function ItemRow({ item, ko, card }: { item: Item; ko: KoMode; card?: CardState }) {
  return (
    <li className="un-item">
      <a href={link('/item', item.id)} className="un-item-main">
        <span className="un-item-line">
          <TargetText text={item.text} lang={item.lang} className="un-item-text" />
          {ko === 'show' && item.koPron && <span className="un-kopron">{item.koPron}</span>}
        </span>
        <span className="un-item-meaning">{item.meaning}</span>
      </a>
      <StrengthDot card={card} />
      <AudioButton text={item.ttsText ?? item.text} lang={item.lang} />
    </li>
  );
}

function DialogueView({ d, lang, ko }: { d: Dialogue; lang: Lang; ko: KoMode }) {
  const [showTr, setShowTr] = useState(true);
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  const mounted = useRef(true);
  const speakerKeys = useMemo(() => Object.keys(d.speakers), [d]);
  const said = useMemo(() => dialogueLines(d, lang), [d, lang]); // each line in its speaker's voice

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (playingRef.current) stopSpeaking();
    };
  }, []);
  useEffect(() => {
    if (!playing) return;
    const onVis = () => {
      if (document.visibilityState === 'hidden') stopSpeaking();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [playing]);

  const toggleAll = () => {
    if (playingRef.current) {
      stopSpeaking();
      playingRef.current = false;
      setPlaying(false);
      return;
    }
    unlockAllAudio();
    playingRef.current = true;
    setPlaying(true);
    void speakLines(said, lang).finally(() => {
      playingRef.current = false;
      if (mounted.current) setPlaying(false);
    });
  };

  return (
    <article className="un-dlg">
      <header className="un-dlg-head">
        <h4 className="un-dlg-title">
          <MixedText text={d.title} />
        </h4>
        {d.setting && (
          <p className="un-dlg-setting">
            <MixedText text={d.setting} />
          </p>
        )}
        <div className="un-dlg-tools">
          <button type="button" className={`un-tool ${playing ? 'on' : ''}`} onClick={toggleAll}>
            <Icon name={playing ? 'stop' : 'play'} size={16} /> {playing ? '멈추기' : '전체 듣기'}
          </button>
          <button type="button" className={`un-tool ${showTr ? 'on' : ''}`} aria-pressed={showTr} onClick={() => setShowTr((v) => !v)}>
            <Icon name={showTr ? 'eye' : 'eyeOff'} size={16} /> 해석
          </button>
        </div>
      </header>
      <ol className="un-dlg-lines">
        {d.lines.map((l, i) => {
          const idx = Math.max(0, speakerKeys.indexOf(l.speaker));
          return (
            <li key={i} className={`un-dlg-line sp${idx % 2}`}>
              <div className="un-dlg-bubble">
                <span className="un-speaker">
                  <MixedText text={d.speakers[l.speaker]?.name ?? l.speaker} />
                </span>
                <TargetText text={l.text} lang={lang} className="un-dlg-text" gloss />
                <KoPron text={l.koPron} mode={ko} />
                {showTr && <span className="un-ex-tr">{l.translation}</span>}
              </div>
              <AudioButton text={said[i].text} lang={lang} voice={said[i].voice} />
            </li>
          );
        })}
      </ol>
    </article>
  );
}

export function Guidebook({ unit, ko, cards }: { unit: UnitContent; ko: KoMode; cards: Record<string, CardState> }) {
  const sections = [unit.grammar.length, unit.items.length, unit.dialogues.length].filter(Boolean).length;
  if (!sections) return null;
  return (
    <div className="un-guides">
      {unit.grammar.length > 0 && (
        <GuideSection icon="book" title="문법" count={unit.grammar.length}>
          {unit.grammar.map((g) => (
            <GrammarView key={g.id} g={g} lang={unit.lang} ko={ko} />
          ))}
        </GuideSection>
      )}
      {unit.items.length > 0 && (
        <GuideSection icon="list" title="단어·표현" count={unit.items.length}>
          <ul className="un-items">
            {unit.items.map((it) => (
              <ItemRow key={it.id} item={it} ko={ko} card={cards[it.id]} />
            ))}
          </ul>
        </GuideSection>
      )}
      {unit.dialogues.length > 0 && (
        <GuideSection icon="chat" title="대화" count={unit.dialogues.length}>
          {unit.dialogues.map((d) => (
            <DialogueView key={d.id} d={d} lang={unit.lang} ko={ko} />
          ))}
        </GuideSection>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Claude cards

export function PracticeCards({ unit, localItems }: { unit: UnitContent; localItems: number }) {
  return (
    <div className="un-actions">
      {unit.roleplay && (
        <a href={`#/roleplay/${unit.id}`} className="un-action purple">
          <span className="un-action-ic" aria-hidden="true">
            <Icon name="chat" size={20} />
          </span>
          <span className="un-action-body">
            <span className="un-action-title">Claude와 롤플레이</span>
            <span className="un-action-sub">
              <MixedText text={unit.roleplay.title} />
            </span>
          </span>
          <Icon name="chev" size={20} />
        </a>
      )}
      <a href={`#/practice/${unit.id}`} className="un-action">
        <span className="un-action-ic" aria-hidden="true">
          <Icon name="sparkles" size={20} />
        </span>
        <span className="un-action-body">
          <span className="un-action-title">Claude 연습문제</span>
          <span className="un-action-sub">{localItems > 0 ? `내가 추가한 문제 ${localItems}개 · 더 만들어 달라기` : 'Claude가 만든 문제로 더 연습해요'}</span>
        </span>
        <Icon name="chev" size={20} />
      </a>
    </div>
  );
}

const MIN_WRITING_CHARS = 40;
const MAX_WRITING_CHARS = 1500;

function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** EN 쓰기 과제: draft kept on this device (localStorage lm:writing:<unitId>), reviewed in the Claude app. */
export function WritingTask({ unitId, writing }: { unitId: string; writing: NonNullable<UnitContent['writing']> }) {
  const [draft, setDraft] = useStoredText(`lm:writing:${unitId}`);
  const maxUrlLen = useStore((s) => s.settings.claude.maxUrlLen);
  const text = draft.trim();
  const chars = Array.from(text).length;
  const fitted = useMemo(
    () => (chars >= MIN_WRITING_CHARS ? writingReview({ task: `${writing.title} — ${writing.task}`, myText: text }, maxUrlLen) : null),
    [chars, text, writing, maxUrlLen],
  );

  const clear = () => {
    void confirmSheet({ title: '쓴 글을 지울까요?', body: '이 기기에 임시 저장된 글이 사라져요.', ok: '지우기', cancel: '취소', tone: 'bad' }).then((ok) => {
      if (ok) setDraft('');
    });
  };

  return (
    <section className="un-write" aria-labelledby={`write-${unitId}`}>
      <div className="un-write-head">
        <span className="un-action-ic" aria-hidden="true">
          <Icon name="pen" size={20} />
        </span>
        <div>
          <div className="un-write-kicker">쓰기 과제</div>
          <h3 className="un-write-title" id={`write-${unitId}`}>
            {writing.title}
          </h3>
        </div>
      </div>
      <p className="un-write-task">
        <RichText text={writing.task} />
      </p>
      {writing.tips && writing.tips.length > 0 && (
        <ul className="un-tips">
          {writing.tips.map((t, i) => (
            <li key={i}>
              <RichText text={t} />
            </li>
          ))}
        </ul>
      )}
      <textarea
        className="textarea un-write-area"
        lang="en"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="여기에 영어로 써 보세요"
        rows={7}
        autoCapitalize="sentences"
        autoCorrect="off"
        spellCheck
        aria-label={`${writing.title} 쓰기`}
      />
      <div className="un-write-meta">
        <span>
          {countWords(draft)} words · {chars.toLocaleString('ko-KR')}/{MAX_WRITING_CHARS.toLocaleString('ko-KR')}자
        </span>
        <span>{draft ? '이 기기에 자동 저장돼요' : ''}</span>
      </div>
      {chars > MAX_WRITING_CHARS && <p className="un-write-warn">첨삭은 앞부분 {MAX_WRITING_CHARS.toLocaleString('ko-KR')}자까지만 보내져요.</p>}
      {fitted ? (
        <AskClaudeLink fitted={fitted} label="Claude에게 첨삭받기" className="btn purple block" context={`${unitId} · 쓰기 과제`} />
      ) : (
        <button type="button" className="btn block" disabled>
          두세 문장 이상 쓰면 첨삭받을 수 있어요
        </button>
      )}
      {draft && (
        <button type="button" className="btn text un-write-clear" onClick={clear}>
          <Icon name="trash" size={18} /> 지우기
        </button>
      )}
    </section>
  );
}
