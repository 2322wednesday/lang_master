// 가나 (#/kana): hiragana/katakana chart tinted by memory strength, character sheet, kana lessons,
// kana review and pitfalls for Korean speakers (docs/SPEC.md §3.6).
import { useCallback, useMemo, useState } from 'react';
import type { Route } from '../lib/router';
import type { KanaChar, KanaContent } from '../types/content';
import { useStore } from '../state/store';
import { KANA_PREFIX, loadKana, manifest, useAsync } from '../lib/content';
import { kanaLessonChars } from '../engine/build';
import { kanaLessons, nextKanaLesson } from '../engine/plan';
import { isDue } from '../lib/srs';
import { speak } from '../lib/tts';
import { Chips, unlockAllAudio } from '../components/common';
import { Icon } from '../components/Icon';
import { EmptyState, ProgressBar, Sheet, TopBar } from '../components/ui';
import { useNow, useScrollTop } from '../home/hooks';
import { LoadError, Loading } from '../home/LoadState';
import { MixedText } from '../home/RichText';
import { KanaChart, KanaLessonList, KanaSheetBody, Pitfalls, SCRIPT_LABEL, StrengthLegend } from '../home/KanaParts';
import { BASIC_KANA_COUNT, kanaGateNote } from '../home/pathModel';
import { basicSet, buildKanaGrid, scriptOf, silentKana, type Script } from '../home/kanaGrid';

/** The selected tab survives leaving and re-opening the screen during this app run. */
let lastScript: Script | null = null;

const SCRIPT_OPTIONS: { value: Script; label: string }[] = [
  { value: 'hiragana', label: SCRIPT_LABEL.hiragana },
  { value: 'katakana', label: SCRIPT_LABEL.katakana },
];

export default function Kana({ route: _route }: { route: Route }) {
  useScrollTop('kana');
  const [attempt, setAttempt] = useState(0);
  const { data, error, loading } = useAsync(() => loadKana(), [attempt]);
  return (
    <>
      <TopBar title="가나" back="/learn/ja" />
      {loading ? (
        <Loading />
      ) : data ? (
        <KanaBody content={data} />
      ) : manifest.ja.kanaLessons.length === 0 ? (
        <EmptyState icon="clock" title="가나 콘텐츠를 준비 중이에요">
          준비되면 여기서 글자 차트와 가나 레슨을 볼 수 있어요.
        </EmptyState>
      ) : (
        <LoadError title="가나를 불러오지 못했어요" error={error} onRetry={() => setAttempt((n) => n + 1)} />
      )}
    </>
  );
}

function KanaBody({ content }: { content: KanaContent }) {
  const cards = useStore((s) => s.cards);
  const progress = useStore((s) => s.progress);
  const autoplay = useStore((s) => s.settings.autoplayAudio);
  const now = useNow();

  // new characters per lesson from the content itself: long lessons are played in parts ("(2/4)")
  const charCounts = useMemo(() => Object.fromEntries(content.lessons.map((l) => [l.id, kanaLessonChars(content, l).chars.length])), [content]);
  const lessonStates = useMemo(() => kanaLessons(manifest, useStore.getState().snapshot(), charCounts), [progress, charCounts]);
  const [script, setScriptState] = useState<Script>(() => lastScript ?? nextKanaLesson(manifest, useStore.getState().snapshot())?.script ?? 'hiragana');
  const setScript = (s: Script) => {
    lastScript = s;
    setScriptState(s);
  };

  const sections = useMemo(() => buildKanaGrid(content.chars, script), [content, script]);
  const stats = useMemo(() => {
    const inScript = content.chars.filter((c) => (c.script ?? scriptOf(c.char)) === script);
    const basic = basicSet(script);
    let learned = 0;
    let basicLearned = 0;
    for (const c of inScript) {
      const card = cards[`${KANA_PREFIX}${c.char}`];
      if (!card || card.st === 0) continue;
      learned++;
      if (basic.has(c.char)) basicLearned++;
    }
    return { total: inScript.length, learned, basicLearned };
  }, [content, script, cards]);

  const due = useMemo(() => {
    let n = 0;
    let any = 0;
    for (const [id, c] of Object.entries(cards)) {
      if (!id.startsWith(KANA_PREFIX)) continue;
      any++;
      if (isDue(c, now)) n++;
    }
    return { n, any };
  }, [cards, now]);

  const lessons = lessonStates.filter((l) => l.script === script);
  const next = lessons.find((l) => l.unlocked && !l.done) ?? null;
  const doneLessons = useMemo(() => new Set(Object.keys(progress.kana).filter((id) => (progress.kana[id] ?? 0) > 0)), [progress]);
  const gateNote = useCallback((id: string) => kanaGateNote(manifest, progress, id), [progress]);

  const [sel, setSel] = useState<KanaChar | null>(null);
  const pick = useCallback(
    (k: KanaChar) => {
      setSel(k);
      if (autoplay && !silentKana(k.char)) {
        unlockAllAudio();
        void speak(k.char, 'ja');
      }
    },
    [autoplay],
  );
  const close = useCallback(() => setSel(null), []);

  return (
    <div className="kn">
      <Chips value={script} options={SCRIPT_OPTIONS} onChange={setScript} />

      <section className="kn-summary" aria-label={`${SCRIPT_LABEL[script]} 진도`}>
        <div className="kn-summary-top">
          <div>
            <div className="kn-summary-n">
              <b>{stats.learned}</b>/{stats.total}
            </div>
            <div className="kn-summary-label">익힌 글자 · 기본 {Math.min(stats.basicLearned, BASIC_KANA_COUNT)}/{BASIC_KANA_COUNT}</div>
          </div>
          {next && (
            <a href={`#/kana/${next.id}`} className="btn ja kn-next">
              <Icon name="play" size={18} />
              <span className="kn-next-text">
                <MixedText text={next.title} />
              </span>
              {/* the part of a long lesson stays visible when the title is cut short */}
              {next.parts > 1 && <span style={{ flex: 'none' }}>{`(${next.part}/${next.parts})`}</span>}
            </a>
          )}
        </div>
        <ProgressBar tone="ja" thin value={stats.learned} max={stats.total || 1} label={`${SCRIPT_LABEL[script]} 익힌 글자`} />
        <StrengthLegend />
      </section>

      {sections.length > 0 ? (
        <KanaChart sections={sections} cards={cards} onPick={pick} />
      ) : (
        <EmptyState icon="clock" title={`${SCRIPT_LABEL[script]} 차트를 준비 중이에요`} />
      )}

      <h2 className="kn-label">레슨</h2>
      {lessons.length > 0 ? (
        <KanaLessonList lessons={lessons} content={content} gateNote={gateNote} />
      ) : (
        <p className="small muted">{SCRIPT_LABEL[script]} 레슨을 준비 중이에요.</p>
      )}

      <div className="kn-review">
        {due.n > 0 ? (
          <a href="#/review/kana" className="btn ja block">
            <Icon name="repeat" size={20} /> 가나 복습 · {due.n}개
          </a>
        ) : (
          <button type="button" className="btn block" disabled>
            <Icon name="repeat" size={20} /> 가나 복습
          </button>
        )}
        <p className="kn-review-note">
          {due.n > 0
            ? '잊을 때쯤 다시 보는 글자들이에요'
            : due.any > 0
              ? '지금은 복습할 가나가 없어요 · 때가 되면 여기와 오늘 탭에 나타나요'
              : '가나 레슨을 마치면 복습할 수 있어요'}
        </p>
      </div>

      {content.pitfalls.length > 0 && (
        <>
          <h2 className="kn-label">헷갈리기 쉬운 점</h2>
          <Pitfalls items={content.pitfalls} />
        </>
      )}

      <Sheet open={!!sel} onClose={close} label={sel ? `${sel.char} 글자` : undefined}>
        {sel && (
          <KanaSheetBody
            k={sel}
            card={cards[`${KANA_PREFIX}${sel.char}`]}
            content={content}
            doneLessons={doneLessons}
            onPick={pick}
            onClose={close}
          />
        )}
      </Sheet>
    </div>
  );
}
