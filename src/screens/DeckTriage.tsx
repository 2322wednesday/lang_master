// 아는 단어 고르기 (#/deck/:setId/triage, fullscreen, SPEC §3.10): 말해보카-style quick check of a
// set's unseen words — [알아요] [몰라요]; "알아요" is verified with a 4-choice meaning check (the right
// meaning + 3 meanings of other words in the set); once picked, every meaning shows its word (the word being
// checked is never glossed or explained before that). The summary offers "아는 단어는 복습에서 빼기"
// (default off), then applyTriage() and back to the set with a toast.
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { DeckSet, Item } from '../types/content';
import { goBack, link, type Route } from '../lib/router';
import { useStore, persistNow } from '../state/store';
import { loadDeck, useAsync } from '../lib/content';
import { speak, stopSpeaking } from '../lib/tts';
import { sfx } from '../lib/sfx';
import { audioText } from '../engine/build';
import { applyTriage } from '../engine/prepare';
import { EmptyState, ProgressBar, TargetText, toast } from '../components/ui';
import { AudioButton, confirmSheet, unlockAllAudio } from '../components/common';
import { Icon } from '../components/Icon';
import { meaningOptions } from '../practice/helpers';
import { initTriage, triageDone, triageReducer } from '../practice/triage';
import { useRetry } from '../practice/hooks';
import { LoadError, Loading } from '../practice/ui';

const speechOf = (w: Item) => audioText(w.ttsText ?? w.text, 'en');

export default function DeckTriage({ route }: { route: Route }) {
  const setId = route.params.setId ?? '';
  const [attempt, retry] = useRetry();
  const data = useAsync(() => loadDeck(setId), [setId, attempt]);
  const setHref = link('/deck', setId);

  if (!data.data)
    return (
      <Shell onClose={() => goBack(setHref)}>
        <div className="pr-tri-body">{data.loading ? <Loading /> : <LoadError title="단어 세트를 불러오지 못했어요" onRetry={retry} />}</div>
      </Shell>
    );
  return <TriageRun key={setId} set={data.data} />;
}

function Shell({ onClose, progress, children }: { onClose: () => void; progress?: ReactNode; children: ReactNode }) {
  return (
    <div className="pr-tri">
      <header className="pr-tri-head">
        <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
          <Icon name="x" />
        </button>
        <div className="grow">{progress}</div>
      </header>
      {children}
    </div>
  );
}

function TriageRun({ set }: { set: DeckSet }) {
  // the words to check are fixed when the screen opens (unseen = no card yet), in set order
  const [words] = useState<Item[]>(() => {
    const cards = useStore.getState().cards;
    return set.items.filter((i) => !cards[i.id]);
  });
  const [st, dispatch] = useReducer(triageReducer, words, (w: Item[]) => initTriage(w.map((i) => i.id)));
  const [hide, setHide] = useState(false);
  const autoplay = useStore((s) => s.settings.autoplayAudio);
  const audioReady = useRef(false);
  const finishing = useRef(false);
  const byId = useMemo(() => new Map(set.items.map((i) => [i.id, i])), [set]);
  // the word of each meaning option (options are meanings of the set's words), shown once picked
  const wordOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const i of set.items) if (!m.has(i.meaning)) m.set(i.meaning, i.text);
    return m;
  }, [set]);
  const setHref = link('/deck', set.id);

  const finished = triageDone(st);
  const word = finished ? undefined : byId.get(st.ids[st.index]);
  const total = st.ids.length;
  const picked = st.picked;
  const correct = picked !== null && picked === st.answer;

  // after the first tap unlocked audio, read each new word aloud (autoplay setting)
  useEffect(() => {
    if (!word || st.phase !== 'ask' || !autoplay || !audioReady.current) return;
    void speak(speechOf(word), 'en');
  }, [word, st.phase, autoplay]);
  useEffect(() => () => stopSpeaking(), []);

  // a correct meaning check moves on by itself; a wrong one waits for "다음"
  useEffect(() => {
    if (st.phase !== 'check' || !correct) return;
    const t = window.setTimeout(() => dispatch({ type: 'next' }), 700);
    return () => window.clearTimeout(t);
  }, [st.phase, correct]);

  const unlock = () => {
    if (audioReady.current) return;
    unlockAllAudio();
    audioReady.current = true;
  };

  const know = () => {
    unlock();
    if (!word) return;
    const { options, answer } = meaningOptions(word, set.items);
    dispatch({ type: 'know', options, answer });
  };
  const dontKnow = () => {
    unlock();
    dispatch({ type: 'dontKnow' });
  };
  const pick = (i: number) => {
    if (picked !== null) return;
    // quick checks follow each other fast: the short chime, never the Christmas bells (they would overlap)
    if (i === st.answer) sfx.correct({ plain: true });
    dispatch({ type: 'pick', choice: i });
  };

  const close = async () => {
    if (st.history.length > 0) {
      const ok = await confirmSheet({
        title: '여기서 그만할까요?',
        body: '지금까지 고른 단어는 반영되지 않아요. 다음에 처음부터 다시 할 수 있어요.',
        ok: '그만하기',
        cancel: '계속하기',
      });
      if (!ok) return;
    }
    stopSpeaking();
    goBack(setHref);
  };

  const finish = () => {
    if (finishing.current) return; // a double tap must not apply twice or go back two screens
    finishing.current = true;
    const n = st.known.length;
    applyTriage(
      set.id,
      st.known.map((id) => ({ id, hide })),
    );
    void persistNow();
    stopSpeaking();
    goBack(setHref);
    toast(n === 0 ? '모든 단어를 학습할 단어로 남겨 뒀어요' : hide ? `아는 단어 ${n}개를 복습에서 뺐어요` : `아는 단어 ${n}개는 가끔만 복습해요`, 3000);
  };

  const progress = (
    <div className="row pr-tri-progress">
      <ProgressBar value={st.index} max={Math.max(1, total)} tone="en" label="진행" />
      <span className="tiny muted">
        {Math.min(st.index + (finished ? 0 : 1), total)}/{total}
      </span>
    </div>
  );

  if (total === 0)
    return (
      <Shell onClose={() => goBack(setHref)}>
        <div className="pr-tri-body">
          <EmptyState icon="checkCircle" title="고를 단어가 없어요">
            이 세트의 단어는 모두 학습을 시작했어요.
          </EmptyState>
        </div>
        <footer className="pr-tri-foot">
          <button type="button" className="btn en block" onClick={() => goBack(setHref)}>
            세트로 돌아가기
          </button>
        </footer>
      </Shell>
    );

  if (finished) {
    const knownItems = st.known.map((id) => byId.get(id)).filter((x): x is Item => !!x);
    return (
      <Shell onClose={() => void close()} progress={progress}>
        <div className="pr-tri-body stack">
          <div className="pr-tri-sum center">
            <span className="pr-tri-sum-icon" aria-hidden="true">
              <Icon name="checkCircle" size={44} />
            </span>
            <div className="h2">다 골랐어요</div>
            <div className="pr-tri-stats">
              <div>
                <b>{knownItems.length}</b>
                <span className="tiny muted">아는 단어</span>
              </div>
              <div>
                <b>{total - knownItems.length}</b>
                <span className="tiny muted">학습할 단어</span>
              </div>
            </div>
          </div>
          {knownItems.length > 0 ? (
            <>
              <label className="card pr-toggle">
                <div className="grow">
                  <div className="h3">아는 단어는 복습에서 빼기</div>
                  <div className="tiny muted">
                    {hide ? '고른 단어는 복습에 나오지 않아요.' : '꺼 두면 고른 단어를 한두 달 뒤에 한 번씩 확인해요.'}
                  </div>
                </div>
                <input type="checkbox" className="switch" checked={hide} onChange={(e) => setHide(e.target.checked)} />
              </label>
              <ul className="list pr-list">
                {knownItems.map((w) => (
                  <li key={w.id} className="pr-known">
                    <TargetText text={w.text} lang="en" className="pr-known-text" />
                    <span className="small muted">{w.meaning}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="small muted center">모르는 단어는 단어장 학습에서 하나씩 문장으로 익혀요.</p>
          )}
        </div>
        <footer className="pr-tri-foot">
          <button type="button" className="btn en block" onClick={finish}>
            완료
          </button>
          {st.history.length > 0 && (
            <button type="button" className="btn text block" onClick={() => dispatch({ type: 'undo' })}>
              <Icon name="undo" size={18} /> 마지막 단어 다시 고르기
            </button>
          )}
        </footer>
      </Shell>
    );
  }

  if (!word) return null;

  return (
    <Shell onClose={() => void close()} progress={progress}>
      <div className={`pr-tri-body ${st.phase}`}>
        <p className="small muted center">{st.phase === 'ask' ? '이 단어를 알아요?' : '알맞은 뜻을 골라 확인해요'}</p>
        <div className={`pr-tri-word ${st.phase === 'check' ? 'compact' : ''}`}>
          <TargetText text={word.text} lang="en" className="pr-tri-text" />
          <div className="row pr-tri-sub">
            {word.pos && <span className="pill">{word.pos}</span>}
            <AudioButton text={speechOf(word)} lang="en" className="speaker small" onPlay={unlock} />
          </div>
        </div>

        {st.phase === 'check' && (
          <div className="stack pr-tri-choices" role="group" aria-label="뜻 고르기">
            {st.options.map((o, i) => {
              const state = picked === null ? '' : i === st.answer ? 'ok' : i === picked ? 'bad' : '';
              const owner = picked === null ? undefined : i === st.answer ? word.text : wordOf.get(o);
              return (
                <button key={i} type="button" className={`choice ${state}`} disabled={picked !== null} onClick={() => pick(i)}>
                  <span className="key">{i + 1}</span>
                  <span className="grow">
                    {o}
                    {owner && (
                      <span className="choice-note" lang="en">
                        {owner}
                      </span>
                    )}
                  </span>
                  {state === 'ok' && <Icon name="check" size={20} title="정답" />}
                  {state === 'bad' && <Icon name="x" size={20} title="오답" />}
                </button>
              );
            })}
            {picked !== null && (
              <p className={`pr-tri-fb ${correct ? 'ok' : 'bad'}`} role="status">
                {correct ? '알고 있는 단어예요' : '괜찮아요, 단어장 학습에서 같이 익혀요'}
              </p>
            )}
          </div>
        )}
      </div>

      <footer className="pr-tri-foot">
        {st.phase === 'ask' ? (
          <>
            <div className="pr-two">
              <button type="button" className="btn ghost" onClick={dontKnow}>
                몰라요
              </button>
              <button type="button" className="btn en" onClick={know}>
                알아요
              </button>
            </div>
            <div className="spread pr-tri-meta">
              <span className="tiny muted">아는 단어 {st.known.length}개</span>
              {st.history.length > 0 && (
                <button type="button" className="btn text pr-sm" onClick={() => dispatch({ type: 'undo' })}>
                  <Icon name="undo" size={18} /> 되돌리기
                </button>
              )}
            </div>
          </>
        ) : picked === null ? (
          <button type="button" className="btn text block" onClick={() => dispatch({ type: 'unsure' })}>
            잘 모르겠어요
          </button>
        ) : (
          <button type="button" className="btn en block" onClick={() => dispatch({ type: 'next' })}>
            다음
          </button>
        )}
      </footer>
    </Shell>
  );
}
