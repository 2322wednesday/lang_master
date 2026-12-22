// Role-play #/roleplay/:unitId (SPEC §3.12): pre-flight card (scenario, roles, goals, expressions), text or
// voice, EN difficulty, the checklist from docs/research/claude-handoff.md Recommendation 6, then a hand-off
// to the Claude app. After coming back the learner can check in ("Claude와 연습했어요", +10 XP twice a day).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Lang, Roleplay as RoleplayContent, UnitContent } from '../types/content';
import type { Route } from '../lib/router';
import { manifest, loadUnit, useAsync } from '../lib/content';
import { plain } from '../lib/ruby';
import { dayKey } from '../lib/dates';
import { newlyUnlocked } from '../lib/achievements';
import { persistNow, useStore } from '../state/store';
import { DIFFICULTY, enRoleplay, jaRoleplay, type Difficulty } from '../ai/templates';
import { EmptyState, LangPill, TargetText, TopBar, toast } from '../components/ui';
import { Chips } from '../components/common';
import { AskClaudeLink } from '../components/AskClaude';
import { Icon } from '../components/Icon';
import { koPronOn, roleplayExpressions } from '../aiui/helpers';
import { LoadError, Loading } from '../aiui/LoadState';
import { readChoice, readLocal, removeLocal, writeLocal } from '../aiui/storage';

type Mode = 'text' | 'voice';
const MODES: readonly Mode[] = ['text', 'voice'];
const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const DIFFICULTY_OPTIONS: { value: Difficulty; label: string }[] = [
  { value: 'easy', label: '쉬움' },
  { value: 'normal', label: '보통' },
  { value: 'hard', label: '어려움' },
];
/** A hand-off counts as "just practised" for this long (the app may be reloaded while Claude is open). */
const HANDOFF_TTL_MS = 6 * 3_600_000;
const modeKey = (lang: Lang) => `lm:rp:mode:${lang}`;
const DIFF_KEY = 'lm:rp:difficulty';
const handoffKey = (unitId: string) => `lm:rp:handoff:${unitId}`;

export default function Roleplay({ route }: { route: Route }) {
  const unitId = route.params.unitId;
  const [nonce, setNonce] = useState(0);
  const unit = useAsync(() => loadUnit(unitId), [unitId, nonce]);

  return (
    <div className="ai-screen">
      <TopBar title="Claude와 롤플레이" back={`/unit/${unitId}`} />
      {unit.loading ? (
        <Loading />
      ) : unit.error || !unit.data ? (
        <LoadError title="단원을 불러오지 못했어요" onRetry={() => setNonce((n) => n + 1)} />
      ) : !unit.data.roleplay ? (
        <EmptyState icon="chat" title="이 단원에는 롤플레이가 아직 없어요">
          <a className="ai-link" href={`#/unit/${unitId}`}>
            단원으로 돌아가기
          </a>
        </EmptyState>
      ) : (
        <RoleplayBody unit={unit.data} rp={unit.data.roleplay} />
      )}
    </div>
  );
}

function RoleplayBody({ unit, rp }: { unit: UnitContent; rp: RoleplayContent }) {
  const lang = unit.lang;
  const koPronMode = useStore((s) => s.settings.koPronMode);
  const maxUrlLen = useStore((s) => s.settings.claude.maxUrlLen);
  // Japanese starts in text (dictation for the learner's turns); English can go straight to voice (research §5)
  const [mode, setMode] = useState<Mode>(() => readChoice(modeKey(lang), MODES, lang === 'ja' ? 'text' : 'voice'));
  const [difficulty, setDifficulty] = useState<Difficulty>(() => readChoice(DIFF_KEY, DIFFICULTIES, 'normal'));
  const [handedOff, setHandedOff] = useState(() => {
    const at = Number(readLocal(handoffKey(unit.id)) ?? 0);
    return at > 0 && Date.now() - at < HANDOFF_TTL_MS;
  });
  const [recorded, setRecorded] = useState(false);

  useEffect(() => writeLocal(modeKey(lang), mode), [lang, mode]);
  useEffect(() => writeLocal(DIFF_KEY, difficulty), [difficulty]);

  const expressions = useMemo(() => roleplayExpressions(unit), [unit]);
  const voice = mode === 'voice';

  const fitted = useMemo(() => {
    const targetExpressions = expressions.map((e) => plain(e)).join(', ');
    const goals = rp.goals.join(' / ');
    if (lang === 'ja') {
      return jaRoleplay(
        {
          unitTitle: unit.title,
          scenarioKo: rp.scenario,
          partnerRole: rp.aiRole,
          myRole: rp.myRole,
          goalKo: goals,
          targetExpressions,
          showKoPron: koPronOn(koPronMode, unit.showKoPron),
          voice,
        },
        maxUrlLen,
      );
    }
    return enRoleplay({ scenario: rp.scenario, partnerRole: rp.aiRole, myRole: rp.myRole, goal: goals, targetExpressions, difficulty, voice }, maxUrlLen);
  }, [unit, rp, lang, expressions, koPronMode, voice, difficulty, maxUrlLen]);

  const onHandoff = () => {
    writeLocal(handoffKey(unit.id), String(Date.now()));
    setHandedOff(true);
    setRecorded(false);
  };

  const recordDone = () => {
    const st = useStore.getState();
    const before = new Set(newlyUnlocked(st.snapshot(), manifest).map((a) => a.id));
    const xp = st.recordAiDone(lang);
    // achievements this check-in made possible (e.g. "Claude와 첫 대화") are celebrated right away
    const fresh = newlyUnlocked(useStore.getState().snapshot(), manifest).filter((a) => !before.has(a.id));
    if (fresh.length) useStore.getState().unlockAchievements(fresh.map((a) => a.id));
    void persistNow();
    removeLocal(handoffKey(unit.id));
    setRecorded(true);
    const badge = fresh.length ? ` · 업적: ${fresh.map((a) => a.title).join(', ')}` : '';
    toast(xp > 0 ? `+${xp} XP${badge}` : `기록했어요${badge}`, fresh.length ? 3600 : undefined);
  };

  return (
    <div className="stack rp">
      <section className={`card stack rp-brief ${lang}`} aria-label="롤플레이 준비">
        <div className="row wrap">
          <LangPill lang={lang} />
          <span className="tiny muted">{unit.title}</span>
        </div>
        <h1 className="h2">{rp.title}</h1>
        <p>{rp.scenario}</p>
        <div className="rp-roles">
          <div className="rp-role">
            <span className="tiny muted">나</span>
            <span className="h3">{rp.myRole}</span>
          </div>
          <div className="rp-role ai">
            <span className="tiny muted">Claude</span>
            <span className="h3">{rp.aiRole}</span>
          </div>
        </div>
        {rp.goals.length > 0 && (
          <div className="stack ai-tight">
            <span className="small muted">목표</span>
            <ul className="rp-goals">
              {rp.goals.map((g) => (
                <li key={g}>
                  <Icon name="target" size={18} /> {g}
                </li>
              ))}
            </ul>
          </div>
        )}
        {expressions.length > 0 && (
          <div className="stack ai-tight">
            <span className="small muted">써 볼 표현</span>
            <div className="rp-exprs">
              {expressions.map((e) => (
                <span key={e} className={`rp-expr ${lang}`}>
                  <TargetText text={e} lang={lang} />
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="card stack" aria-label="연습 방법">
        <div className="h3">연습 방법</div>
        <div className="seg" role="radiogroup" aria-label="텍스트 또는 음성">
          {MODES.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
              <Icon name={m === 'text' ? 'keyboard' : 'mic'} size={18} /> {m === 'text' ? '텍스트' : '음성'}
            </button>
          ))}
        </div>
        {lang === 'ja' && voice && (
          <p className="tiny muted">일본어 음성 모드는 아직 베타예요. 알아듣기 어려우면 텍스트로 바꿔도 괜찮아요.</p>
        )}
        {lang === 'en' && (
          <div className="stack ai-tight">
            <span className="small muted">난이도</span>
            <Chips value={difficulty} options={DIFFICULTY_OPTIONS} onChange={setDifficulty} />
            <span className="tiny muted">{DIFFICULTY[difficulty]}</span>
          </div>
        )}
      </section>

      <section className="card stack" aria-label="시작 전 확인">
        <div className="h3">시작 전 확인</div>
        <ol className="rp-check">
          {checklist(lang, voice).map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ol>
      </section>

      <AskClaudeLink fitted={fitted} label="Claude에서 시작" className="btn purple block" context={`${unit.id} · 롤플레이`} onHandoff={onHandoff} />
      <details className="ai-details">
        <summary>Claude에 보낼 내용 보기</summary>
        <pre className="ai-pre">{fitted.full}</pre>
      </details>

      {handedOff && (
        <section className={`card stack rp-done ${recorded ? 'ok' : ''}`} aria-live="polite">
          {recorded ? (
            <>
              <div className="row">
                <Icon name="checkCircle" /> <span className="h3">기록했어요</span>
              </div>
              <p className="small muted">수고했어요. 오늘 배운 표현은 복습에서 다시 만나요.</p>
              <TodayAiCount />
            </>
          ) : (
            <>
              <div className="h3">Claude와 연습을 마쳤나요?</div>
              <p className="small muted">연습했다면 기록해 두세요. 하루 두 번까지 XP가 쌓여요.</p>
              <button type="button" className="btn ok block" onClick={recordDone}>
                <Icon name="check" /> Claude와 연습했어요
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function TodayAiCount() {
  const count = useStore((s) => s.stats.days[dayKey()]?.ai ?? 0);
  return count > 0 ? <p className="tiny muted">오늘 Claude 연습 {count}번</p> : null;
}

/** Pre-flight checklist (research Recommendation 6), filtered by language and text/voice. */
function checklist(lang: Lang, voice: boolean): ReactNode[] {
  const voiceLang = lang === 'en' ? <span lang="en">English</span> : <span lang="ja">日本語</span>;
  const sayIt = lang === 'en' ? <span lang="en">Let's speak English</span> : <span lang="ja">日本語で話しましょう</span>;
  const items: ReactNode[] = ['Claude가 열리면 내용을 확인하고 보내기를 눌러 주세요.'];
  if (voice) {
    items.push('첫 대사가 오면 입력창 옆 음파 아이콘을 눌러 음성 모드를 켜세요.');
    items.push(
      <>
        음성 언어를 {voiceLang}로: 설정 › Voice and dictation › Voice mode Language — 처음엔 기기 언어(한국어)로 시작할 수 있어요. 말로 '{sayIt}'라고 해도 돼요.
      </>,
    );
    items.push('시끄러우면 눌러서 말하기(push-to-talk)를 쓰고, 음성 모드 톱니바퀴에서 속도를 조절하세요.');
    items.push(
      lang === 'en'
        ? "끝낼 때: 음성 모드를 끝낸 뒤 'END'를 입력하면 피드백을 받아요."
        : "끝낼 때: 음성 모드를 끝낸 뒤 '피드백'을 입력하면 한국어로 정리해 줘요.",
    );
  } else if (lang === 'en') {
    items.push("막히면 'hint'라고 쓰면 자연스러운 대답 예시를 보여 줘요.");
    items.push("끝낼 때: 'END'라고 쓰면 한국어 피드백을 받아요.");
  } else {
    items.push("끝낼 때: '끝'이라고 쓰면 한국어로 정리해 줘요.");
    items.push(
      '일본어로 말해서 입력하려면 입력창의 마이크(받아쓰기)를 쓰세요. 받아쓰기 언어는 설정 › Voice and dictation › Dictation의 Language에서 일본어로 바꾸고, 끝나면 원래대로 돌려 두세요.',
    );
  }
  return items;
}
