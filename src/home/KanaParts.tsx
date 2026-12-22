// Building blocks of the kana screen (#/kana). Styles: src/styles/learn.css (".kn-*").
import { useMemo } from 'react';
import type { KanaChar, KanaContent, KanaGroup } from '../types/content';
import type { CardState } from '../types/state';
import { kanaLessonParts } from '../engine/build';
import { kanaLessonTitle, type KanaLessonState } from '../engine/plan';
import { strength } from '../lib/srs';
import { KANA_PREFIX } from '../lib/items';
import { AudioButton, STRENGTH_LABEL, StrengthDot } from '../components/common';
import { Icon } from '../components/Icon';
import { TargetText } from '../components/ui';
import { MixedText, RichText } from './RichText';
import { LessonRow } from './UnitParts';
import { groupOf, silentKana, wordsWithKana, type KanaGridSection } from './kanaGrid';

export const SCRIPT_LABEL = { hiragana: '히라가나', katakana: '가타카나' } as const;

const GROUP_LABEL: Record<KanaGroup, string> = {
  basic: '기본',
  dakuten: '탁음',
  handakuten: '반탁음',
  youon: '요음',
  sokuon: '촉음',
  long: '장음',
  extended: '특수 표기',
};

// ---------------------------------------------------------------- chart

export function KanaChart({ sections, cards, onPick }: { sections: KanaGridSection[]; cards: Record<string, CardState>; onPick: (k: KanaChar) => void }) {
  return (
    <div className="kn-chart">
      {sections.map((sec) => (
        <section key={sec.id} className="kn-sec" aria-label={sec.title}>
          <h3 className="kn-sec-title">{sec.title}</h3>
          <div className={`kn-grid c${sec.cols}`}>
            {sec.rows.flat().map((k, i) => {
              if (!k) return <span key={`blank-${i}`} className="kn-cell blank" aria-hidden="true" />;
              const s = strength(cards[`${KANA_PREFIX}${k.char}`]);
              return (
                <button
                  key={k.char}
                  type="button"
                  className={`kn-cell s-${s}`}
                  onClick={() => onPick(k)}
                  aria-label={`${k.char} ${k.koPron}, ${STRENGTH_LABEL[s]}`}
                >
                  <TargetText text={k.char} lang="ja" className="kn-ch" />
                  <span className="kn-ko">{k.koPron}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export function StrengthLegend() {
  const keys = ['new', 'learning', 'young', 'mature'] as const;
  return (
    <ul className="kn-legend" aria-label="글자 색 안내">
      {keys.map((k) => (
        <li key={k}>
          <i className={`kn-swatch s-${k}`} aria-hidden="true" />
          {STRENGTH_LABEL[k]}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- character sheet

export function KanaSheetBody({
  k,
  card,
  content,
  doneLessons,
  onPick,
  onClose,
}: {
  k: KanaChar;
  card?: CardState;
  content: KanaContent;
  doneLessons: ReadonlySet<string>;
  onPick: (k: KanaChar) => void;
  onClose: () => void;
}) {
  const words = useMemo(() => wordsWithKana(content, k.char, doneLessons), [content, k.char, doneLessons]);
  const confusables = useMemo(
    () => (k.confusables ?? []).filter((c) => c !== k.char).map((c) => content.chars.find((x) => x.char === c) ?? c),
    [k, content],
  );
  const audible = !silentKana(k.char);
  return (
    <div className="kn-sheet">
      <div className="kn-sheet-top">
        <TargetText text={k.char} lang="ja" className="kn-sheet-char" />
        <div className="kn-sheet-info">
          <div className="kn-sheet-pron">{k.koPron}</div>
          {/* romaji is allowed inside kana cards only (SPEC §5) */}
          <div className="kn-romaji" lang="ja-Latn">
            {k.romaji}
          </div>
          <div className="kn-sheet-meta">
            {SCRIPT_LABEL[k.script]} · {GROUP_LABEL[groupOf(k)]}
            {k.row ? (
              <>
                {' · '}
                <MixedText text={k.row} />
              </>
            ) : null}
          </div>
          <StrengthDot card={card} withLabel />
        </div>
      </div>
      {audible && (
        <div className="kn-sheet-audio">
          <AudioButton text={k.char} lang="ja" className="speaker ja" size={28} label="소리 듣기" />
          <AudioButton text={k.char} lang="ja" className="speaker ja small" size={22} slow label="천천히 듣기" />
        </div>
      )}

      {k.mnemonic && (
        <div className="kn-box">
          <div className="kn-box-title">
            <Icon name="sparkles" size={16} /> 기억법
          </div>
          <p>
            <RichText text={k.mnemonic} />
          </p>
        </div>
      )}

      {confusables.length > 0 && (
        <div className="kn-box">
          <div className="kn-box-title">
            <Icon name="alert" size={16} /> 헷갈리기 쉬운 글자
          </div>
          <div className="kn-conf">
            {confusables.map((c) =>
              typeof c === 'string' ? (
                <span key={c} className="kn-conf-btn static">
                  <TargetText text={c} lang="ja" />
                </span>
              ) : (
                <button key={c.char} type="button" className="kn-conf-btn" onClick={() => onPick(c)} aria-label={`${c.char} ${c.koPron} 보기`}>
                  <TargetText text={c.char} lang="ja" className="kn-conf-ch" />
                  <span className="kn-conf-ko">{c.koPron}</span>
                </button>
              ),
            )}
          </div>
        </div>
      )}

      {words.length > 0 && (
        <div className="kn-box">
          <div className="kn-box-title">
            <Icon name="book" size={16} /> 이 글자가 들어간 단어
          </div>
          <ul className="kn-words">
            {words.map((w) => (
              <li key={w.text}>
                <span className="kn-word-main">
                  <TargetText text={w.text} lang="ja" className="kn-word" />
                  <span className="kn-word-sub">
                    {w.koPron} · {w.meaning}
                  </span>
                </span>
                <AudioButton text={w.text} lang="ja" label={`${w.meaning} 듣기`} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <button type="button" className="btn ghost block" onClick={onClose}>
        닫기
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- lessons

export function KanaLessonList({
  lessons,
  content,
  gateNote,
}: {
  lessons: KanaLessonState[];
  content: KanaContent;
  gateNote: (lessonId: string) => string;
}) {
  const nextId = lessons.find((l) => l.unlocked && !l.done)?.id;
  // the characters of the part an unfinished lesson plays next (all of them for a lesson played in one go)
  const charsOf = (l: KanaLessonState): string[] => {
    const all = content.lessons.find((x) => x.id === l.id)?.chars ?? [];
    if (l.done || l.parts <= 1 || !all.length) return all;
    return kanaLessonParts(content, l.id)[l.part - 1]?.map((c) => c.char) ?? all;
  };
  return (
    <ol className="ls-list" aria-label="가나 레슨">
      {lessons.map((l, i) => {
        const open = l.done || l.unlocked;
        const chars = charsOf(l);
        const state = l.done ? 'done' : l.id === nextId ? 'next' : l.unlocked ? 'open' : 'locked';
        // a long lesson is played in parts: an open one shows the part its next session plays ("(2/4)")
        const title = open && !l.done ? kanaLessonTitle(l) : l.title;
        return (
          <li key={l.id}>
            <LessonRow
              href={open ? `#/kana/${l.id}` : null}
              className={state}
              no={l.done ? <Icon name="check" size={18} /> : !open ? <Icon name="lock" size={16} /> : i + 1}
              title={<MixedText text={title} />}
              sub={
                !open ? (
                  gateNote(l.id)
                ) : chars.length > 0 ? (
                  <TargetText text={chars.slice(0, 12).join(' ') + (chars.length > 12 ? ' …' : '')} lang="ja" className="ls-chars" />
                ) : (
                  SCRIPT_LABEL[l.script]
                )
              }
              end={
                l.done ? (
                  <span className="ls-state">다시 하기</span>
                ) : state === 'next' ? (
                  <span className="ls-go">{l.started ? '이어서' : '시작'}</span>
                ) : !open ? (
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

// ---------------------------------------------------------------- pitfalls

export function Pitfalls({ items }: { items: KanaContent['pitfalls'] }) {
  return (
    <div className="un-guides">
      {items.map((p, i) => (
        <details key={i} className="un-guide">
          <summary>
            <span className="un-guide-ic" aria-hidden="true">
              <Icon name="alert" size={20} />
            </span>
            <span className="un-guide-title">
              <MixedText text={p.title} />
            </span>
            <span className="un-guide-chev" aria-hidden="true">
              <Icon name="down" size={20} />
            </span>
          </summary>
          <div className="un-guide-body">
            <p className="un-gp-exp">
              <RichText text={p.explanation} />
            </p>
            {p.examples.length > 0 && (
              <ul className="kn-pit-ex">
                {p.examples.map((ex, j) => (
                  <li key={j}>
                    <RichText text={ex} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}
