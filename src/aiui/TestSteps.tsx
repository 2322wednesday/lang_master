// Step views of the "Claude 연결 테스트" wizard (screens/ClaudeTest.tsx holds the state machine).
// Every test link is a real <a href> the learner taps (universal links need a genuine tap); its click
// handler copies the test text synchronously and starts watching for the return to Lang Master.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { claudeNewChatUrl, copyNow, longTestPrompt, safariUrl, shareText, TEST_PROMPT, type ClaudeRoute } from '../ai/handoff';
import { goBack } from '../lib/router';
import { useStore } from '../state/store';
import { Icon, type IconName } from '../components/Icon';
import { ClaudeStatus, lengthLabel, ROUTE_HELP, ROUTE_LABEL } from './ClaudeStatus';
import {
  LONG_MARKER,
  MEDIUM_CHARS,
  MEDIUM_MARKER,
  maxUrlLenOf,
  mediumTestPrompt,
  routeOf,
  stepGroup,
  STEP_GROUPS,
  type FillAnswer,
  type LengthAnswer,
  type LengthStepId,
  type RunStepId,
  type Runs,
  type SafariAnswer,
  type ShareAnswer,
  type StepId,
} from './calibration';
import { useReturnWatch } from './useReturnWatch';

const GROUP_NAMES = ['', '기본 링크', 'Claude 앱 링크', '질문 길이', '다른 방법'];

// ---------------------------------------------------------------- shared bits

function StepHeader({ step, title }: { step: StepId; title: string }) {
  const group = stepGroup(step);
  return (
    <header className="ct-head">
      <div className="ct-dots" aria-hidden="true">
        {Array.from({ length: STEP_GROUPS }, (_, i) => i + 1).map((g) => (
          <i key={g} className={g < group ? 'done' : g === group ? 'on' : ''} />
        ))}
      </div>
      <span className="small muted">
        {group}단계 · {GROUP_NAMES[group]}
      </span>
      <h1 className="h2">{title}</h1>
    </header>
  );
}

function AnswerButton({ icon, tone, onClick, children }: { icon: IconName; tone?: 'ok'; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`choice ct-answer${tone === 'ok' ? ' ct-yes' : ''}`} onClick={onClick}>
      <Icon name={icon} size={22} />
      <span>{children}</span>
    </button>
  );
}

function BackLink({ onBack }: { onBack: () => void }) {
  return (
    <button type="button" className="btn text" onClick={onBack}>
      <Icon name="back" /> 이전 단계로
    </button>
  );
}

/** Japanese runs (kana/kanji, with a kana reading in brackets) get lang="ja" for the right glyphs. */
const JA_RUN = /([\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]+(?:\([\u3040-\u30ff]+\))?)/;
function MixedText({ text }: { text: string }) {
  return (
    <>
      {text.split(JA_RUN).map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} lang="ja">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

function TestSample() {
  return (
    <figure className="ct-sample">
      <figcaption className="tiny muted">입력창에 이 문장이 보이면 성공이에요</figcaption>
      <p>
        <MixedText text={TEST_PROMPT} />
      </p>
    </figure>
  );
}

function HowToReturn() {
  return <p className="tiny muted">돌아올 때는 화면 왼쪽 위의 '◀ Lang Master'를 누르거나 홈 화면에서 Lang Master를 다시 여세요.</p>;
}

function ColdStart() {
  return (
    <div className="ct-cold">
      <p className="h3">Claude 앱을 위로 밀어 완전히 종료한 뒤 다시 눌러 주세요</p>
      <p className="small muted">화면 아래 가장자리에서 위로 쓸어 올린 채 잠깐 멈추면 앱 목록이 나와요. Claude를 위로 밀어 닫고, Lang Master로 돌아와 아래 버튼을 누르세요.</p>
    </div>
  );
}

/** Scrolls the follow-up question into view once the learner is back. */
function useRevealOnBack<T extends HTMLElement>(back: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (back) ref.current?.scrollIntoView?.({ block: 'center' });
  }, [back]);
  return ref;
}

// ---------------------------------------------------------------- intro

export function IntroStep({ onStart, resumable, onResume }: { onStart: () => void; resumable: boolean; onResume: () => void }) {
  const tested = useStore((s) => s.settings.claude.testedAt !== undefined);
  return (
    <div className="stack ct-body">
      <header className="ct-hero">
        <span className="ai-icon big" aria-hidden="true">
          <Icon name="globe" />
        </span>
        <h1 className="title">Claude 연결 테스트</h1>
        <p className="muted">이 iPhone에서 Claude 앱으로 질문을 넘기는 가장 좋은 방법을 찾아요. 2~3분이면 끝나요.</p>
      </header>
      <section className="card stack">
        <div className="h3">이렇게 진행해요</div>
        <ol className="ct-list">
          <li>버튼을 누르면 Claude가 열리고 테스트 문장이 입력창에 들어가요.</li>
          <li>문장이 들어 있는지 확인만 하고, 보내지 말고 Lang Master로 돌아오세요.</li>
          <li>돌아오면 어땠는지 물어볼게요. 답에 따라 다음 단계가 정해져요.</li>
        </ol>
      </section>
      <section className="card flat stack">
        <p className="small">
          <Icon name="info" /> Claude 앱이 설치되어 있고 로그인된 상태여야 해요.
        </p>
        <p className="small">
          Claude 화면에 '링크로 채워진 프롬프트' 주의 문구가 보일 수 있어요. Lang Master가 만든 테스트 문장이니 괜찮아요. 보내기를 누르기 전에는 아무것도
          전송되지 않아요.
        </p>
        <HowToReturn />
      </section>
      {tested && <ClaudeStatus showLink={false} title="지난 테스트 결과" />}
      {resumable ? (
        <>
          <button type="button" className="btn purple block" onClick={onResume}>
            하던 테스트 이어서 하기
          </button>
          <button type="button" className="btn ghost block" onClick={onStart}>
            처음부터 다시
          </button>
        </>
      ) : (
        <button type="button" className="btn purple block" onClick={onStart}>
          테스트 시작
        </button>
      )}
      <button type="button" className="btn text" onClick={() => goBack('/settings')}>
        나중에 할게요
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- step 1 / 2: does the short prompt arrive?

const RUN_COPY: Record<RunStepId, { title: string; route: ClaudeRoute; cold: boolean; button: string }> = {
  u1: { title: '기본 링크로 열기', route: 'universal', cold: false, button: 'Claude 열기' },
  u2: { title: 'Claude를 끈 뒤 기본 링크로 열기', route: 'universal', cold: true, button: 'Claude 다시 열기' },
  s1: { title: 'Claude 앱 링크로 열기', route: 'scheme', cold: false, button: 'Claude 앱 링크로 열기' },
  s2: { title: 'Claude를 끈 뒤 앱 링크로 열기', route: 'scheme', cold: true, button: 'Claude 앱 링크로 다시 열기' },
};

interface StepProps<A> {
  /** a link of this step was opened before the app was reloaded */
  resumed: boolean;
  onOpened: () => void;
  onAnswer: (a: A) => void;
  onBack: () => void;
}

export function RunStep({ step, runs, resumed, onOpened, onAnswer, onBack }: StepProps<FillAnswer> & { step: RunStepId; runs: Runs }) {
  const c = RUN_COPY[step];
  const watch = useReturnWatch(resumed);
  const back = watch.phase === 'back';
  const questionRef = useRevealOnBack<HTMLElement>(back);

  let lead: ReactNode;
  if (step === 'u1') lead = '먼저 Claude 앱을 한 번 열었다가 Lang Master로 돌아오세요(Claude가 뒤에 켜져 있는 상태). 그다음 아래 버튼을 누르세요.';
  else if (step === 's1')
    lead = (
      <>
        {runs.u1 === 'filled' ? 'Claude가 꺼져 있을 때 기본 링크로는 질문이 들어가지 않았어요.' : '기본 링크로는 질문이 들어가지 않았어요.'} 이번에는 Claude 앱 전용 링크(claude://)로
        열어 볼게요. 확인 창이 뜨면 '열기'를 눌러 주세요.
      </>
    );
  else if (step === 's2') lead = "같은 앱 링크를 Claude가 꺼진 상태에서 확인해요. 확인 창이 뜨면 '열기'를 눌러 주세요.";
  else lead = '같은 링크를 Claude가 꺼진 상태에서 한 번 더 확인해요. 처음 여는 경우에도 질문이 들어가야 하거든요.';

  return (
    <div className="stack ct-body">
      <StepHeader step={step} title={c.title} />
      <section className="card stack">
        <p>{lead}</p>
        {c.cold && <ColdStart />}
        <TestSample />
        <a
          className="btn purple block"
          href={claudeNewChatUrl(TEST_PROMPT, c.route)}
          rel="noopener"
          onClick={() => {
            void copyNow(TEST_PROMPT);
            watch.arm();
            onOpened();
          }}
        >
          <Icon name="external" /> {c.button}
        </a>
        {watch.phase === 'waiting' && <p className="small muted center">Claude에서 입력창을 확인한 뒤 이 화면으로 돌아오세요.</p>}
        <HowToReturn />
      </section>
      {back && (
        <section ref={questionRef} className="card stack ct-question" aria-live="polite">
          <div className="h3">Claude 앱 입력창에 테스트 문장이 그대로 들어 있었나요?</div>
          <p className="tiny muted">일부만 들어갔거나 글자가 깨졌다면 두 번째를 골라 주세요. 테스트 문장은 보내지 말고 지워 주세요.</p>
          <div className="stack ct-answers">
            <AnswerButton icon="checkCircle" tone="ok" onClick={() => onAnswer('filled')}>
              예
            </AnswerButton>
            <AnswerButton icon="xCircle" onClick={() => onAnswer('empty')}>
              앱은 열렸지만 비어 있었어요
            </AnswerButton>
            <AnswerButton icon="globe" onClick={() => onAnswer('web')}>
              웹/로그인 화면이 열렸어요
            </AnswerButton>
            {!watch.left && (
              <AnswerButton icon="x" onClick={() => onAnswer('nothing')}>
                아무것도 열리지 않았어요
              </AnswerButton>
            )}
          </div>
        </section>
      )}
      <BackLink onBack={onBack} />
    </div>
  );
}

// ---------------------------------------------------------------- step 3: how long a prompt arrives whole

const LENGTH_COPY: Record<LengthStepId, { title: string; marker: string; lead: string; button: string; make: () => string }> = {
  long: {
    title: '긴 질문이 끝까지 들어가나요?',
    marker: LONG_MARKER,
    lead: '약 1,500자짜리 긴 문장으로 Claude를 열어요. 긴 롤플레이나 오답 해설도 한 번에 채울 수 있는지 확인해요.',
    button: '긴 문장으로 Claude 열기',
    make: longTestPrompt,
  },
  medium: {
    title: '보통 길이 질문은 들어가나요?',
    marker: MEDIUM_MARKER,
    lead: `긴 문장은 끝까지 들어가지 않았어요. 평소 질문 길이(약 ${MEDIUM_CHARS}자)로 한 번 더 확인해요.`,
    button: '보통 길이로 Claude 열기',
    make: mediumTestPrompt,
  },
};

export function LengthStep({ step, route, resumed, onOpened, onAnswer, onBack }: StepProps<LengthAnswer> & { step: LengthStepId; route: ClaudeRoute }) {
  const c = LENGTH_COPY[step];
  const prompt = useMemo(() => c.make(), [c]);
  const watch = useReturnWatch(resumed);
  const back = watch.phase === 'back';
  const questionRef = useRevealOnBack<HTMLElement>(back);

  return (
    <div className="stack ct-body">
      <StepHeader step={step} title={c.title} />
      <section className="card stack">
        <p>{c.lead}</p>
        <p className="small muted">
          지금 쓰는 방법: {ROUTE_LABEL[route]}. Claude가 열리면 입력창을 맨 아래까지 스크롤해서 마지막 줄을 봐 주세요.
        </p>
        <figure className="ct-sample">
          <figcaption className="tiny muted">마지막 줄에 이 표시가 있으면 성공이에요</figcaption>
          <p className="ct-marker">{c.marker}</p>
        </figure>
        <a
          className="btn purple block"
          href={claudeNewChatUrl(prompt, route)}
          rel="noopener"
          onClick={() => {
            void copyNow(prompt);
            watch.arm();
            onOpened();
          }}
        >
          <Icon name="external" /> {c.button}
        </a>
        {watch.phase === 'waiting' && <p className="small muted center">Claude에서 마지막 줄을 확인한 뒤 이 화면으로 돌아오세요.</p>}
        <HowToReturn />
      </section>
      {back && (
        <section ref={questionRef} className="card stack ct-question" aria-live="polite">
          <div className="h3">입력창 맨 끝에 '{c.marker}'이 보이나요?</div>
          <div className="stack ct-answers">
            <AnswerButton icon="checkCircle" tone="ok" onClick={() => onAnswer('marker')}>
              예, 보여요
            </AnswerButton>
            <AnswerButton icon="xCircle" onClick={() => onAnswer('cut')}>
              아니요, 중간에 끊겼어요
            </AnswerButton>
            <AnswerButton icon="x" onClick={() => onAnswer('empty')}>
              입력창이 비어 있었어요
            </AnswerButton>
            {!watch.left && (
              <AnswerButton icon="alert" onClick={() => onAnswer('nothing')}>
                아무것도 열리지 않았어요
              </AnswerButton>
            )}
          </div>
        </section>
      )}
      <BackLink onBack={onBack} />
    </div>
  );
}

// ---------------------------------------------------------------- step 4 (optional): share sheet, Safari

const SHARE_RESULT: Record<ShareAnswer, string> = {
  filled: 'Claude 입력창에 들어가요. 공유 시트로도 보낼 수 있어요.',
  sent: '고르자마자 바로 보내져요. 롤플레이처럼 긴 대화에는 쓰지 마세요.',
  missing: '공유 목록에 Claude가 없어요.',
  unsupported: '이 기기에서는 공유 시트를 쓸 수 없어요.',
};
const SAFARI_RESULT: Record<SafariAnswer, string> = {
  filled: 'Safari에서도 열 수 있어요.',
  login: 'Safari에 로그인돼 있지 않아요. 이 방법은 숨길게요.',
  nothing: 'Safari로 열리지 않아요. 이 방법은 숨길게요.',
};
/** one-word versions for the summary table */
const SHARE_SHORT: Record<ShareAnswer, string> = { filled: '입력창에 들어가요', sent: '바로 보내져요', missing: '목록에 없어요', unsupported: '쓸 수 없어요' };
const SAFARI_SHORT: Record<SafariAnswer, string> = { filled: '열려요', login: '로그인 필요 · 숨김', nothing: '안 열려요 · 숨김' };

const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

export function ExtraStep({ runs, onPatch, onDone, onBack }: { runs: Runs; onPatch: (p: Partial<Runs>) => void; onDone: () => void; onBack: () => void }) {
  const shareSupported = canShare();
  const [askShare, setAskShare] = useState(false);
  const safari = useReturnWatch();
  const shareRef = useRevealOnBack<HTMLDivElement>(askShare);
  const safariRef = useRevealOnBack<HTMLDivElement>(safari.phase === 'back');
  const tried = runs.share !== undefined || runs.safari !== undefined;

  return (
    <div className="stack ct-body">
      <StepHeader step="extra" title="다른 방법도 확인할까요?" />
      <p className="small muted">Claude가 열리지 않을 때 쓰는 방법이에요. 건너뛰어도 괜찮아요.</p>

      <section className="card stack" aria-label="공유 시트">
        <div className="row">
          <Icon name="share" size={22} />
          <div className="h3">공유 시트</div>
        </div>
        {runs.share ? (
          <ResultLine
            text={SHARE_RESULT[runs.share]}
            onRetry={() => {
              setAskShare(false);
              onPatch({ share: undefined });
            }}
          />
        ) : !shareSupported ? (
          <p className="small muted">{SHARE_RESULT.unsupported}</p>
        ) : (
          <>
            <p className="small">공유 목록에서 Claude를 골라 보세요. 테스트 문장이라 바로 보내져도 괜찮아요.</p>
            <button
              type="button"
              className="btn ghost block"
              onClick={() => {
                // navigator.share runs synchronously inside this tap; the question follows when the sheet closes
                void shareText(TEST_PROMPT).then(() => setAskShare(true));
              }}
            >
              <Icon name="share" /> 공유 시트 열기
            </button>
            {askShare && (
              <div ref={shareRef} className="stack ct-question" aria-live="polite">
                <div className="h3">Claude를 골랐을 때 어떻게 됐나요?</div>
                <div className="stack ct-answers">
                  <AnswerButton icon="checkCircle" tone="ok" onClick={() => onPatch({ share: 'filled' })}>
                    입력창에 들어갔고 보내지 않았어요
                  </AnswerButton>
                  <AnswerButton icon="bolt" onClick={() => onPatch({ share: 'sent' })}>
                    바로 보내졌어요
                  </AnswerButton>
                  <AnswerButton icon="x" onClick={() => onPatch({ share: 'missing' })}>
                    목록에 Claude가 없었어요
                  </AnswerButton>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="card stack" aria-label="Safari로 열기">
        <div className="row">
          <Icon name="globe" size={22} />
          <div className="h3">Safari로 열기</div>
        </div>
        {runs.safari ? (
          <ResultLine
            text={SAFARI_RESULT[runs.safari]}
            onRetry={() => {
              safari.reset();
              onPatch({ safari: undefined });
            }}
          />
        ) : (
          <>
            <p className="small">Safari에 claude.ai 로그인이 되어 있을 때 쓰는 방법이에요.</p>
            <a
              className="btn ghost block"
              href={safariUrl(TEST_PROMPT)}
              rel="noopener"
              onClick={() => {
                void copyNow(TEST_PROMPT);
                safari.arm();
              }}
            >
              <Icon name="external" /> Safari에서 열기
            </a>
            {safari.phase === 'back' && (
              <div ref={safariRef} className="stack ct-question" aria-live="polite">
                <div className="h3">Safari에서 테스트 문장이 들어 있었나요?</div>
                <div className="stack ct-answers">
                  <AnswerButton icon="checkCircle" tone="ok" onClick={() => onPatch({ safari: 'filled' })}>
                    예
                  </AnswerButton>
                  <AnswerButton icon="user" onClick={() => onPatch({ safari: 'login' })}>
                    로그인 화면이 나왔어요
                  </AnswerButton>
                  <AnswerButton icon="x" onClick={() => onPatch({ safari: 'nothing' })}>
                    아무것도 열리지 않았어요
                  </AnswerButton>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <button type="button" className="btn purple block" onClick={onDone}>
        {tried ? '결과 보기' : '건너뛰고 결과 보기'}
      </button>
      <BackLink onBack={onBack} />
    </div>
  );
}

function ResultLine({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className="spread">
      <p className="small">{text}</p>
      <button type="button" className="btn text" onClick={onRetry}>
        다시 하기
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- summary

function routeReason(r: Runs): string {
  const route = routeOf(r);
  if (route === 'universal') return '기본 링크로 두 번 모두 질문이 잘 들어갔어요.';
  if (route === 'scheme')
    return r.u1 === 'filled'
      ? 'Claude가 꺼져 있을 때 기본 링크로는 질문이 들어가지 않았지만, 앱 링크로는 두 번 모두 잘 들어갔어요.'
      : '기본 링크로는 질문이 들어가지 않았지만, 앱 링크로는 두 번 모두 잘 들어갔어요.';
  return '링크로는 질문이 확실하게 채워지지 않았어요. 질문은 항상 복사되니 입력창을 길게 눌러 붙여넣으면 돼요.';
}

export function SummaryStep({ runs, onRestart }: { runs: Runs; onRestart: () => void }) {
  const ios = useStore((s) => s.settings.claude.ios);
  const route = routeOf(runs);
  const ok = route !== 'copy';
  return (
    <div className="stack ct-body">
      <header className="ct-hero">
        <span className={`ai-icon big ${ok ? 'ok' : ''}`} aria-hidden="true">
          <Icon name={ok ? 'checkCircle' : 'copy'} />
        </span>
        <h1 className="title">테스트를 마쳤어요</h1>
        <p className="muted">{routeReason(runs)}</p>
      </header>
      <section className="card stack" aria-label="테스트 결과">
        <dl className="ai-kv">
          <div>
            <dt>여는 방법</dt>
            <dd>{ROUTE_LABEL[route]}</dd>
          </div>
          {ok && (
            <div>
              <dt>질문 길이</dt>
              <dd>{lengthLabel(maxUrlLenOf(runs))}</dd>
            </div>
          )}
          <div>
            <dt>Safari로 열기</dt>
            <dd>{runs.safari ? SAFARI_SHORT[runs.safari] : '확인하지 않았어요'}</dd>
          </div>
          <div>
            <dt>공유 시트</dt>
            <dd>{runs.share ? SHARE_SHORT[runs.share] : canShare() ? '확인하지 않았어요' : SHARE_SHORT.unsupported}</dd>
          </div>
          {ios && (
            <div>
              <dt>iOS</dt>
              <dd>{ios}</dd>
            </div>
          )}
        </dl>
        <p className="small muted">{ROUTE_HELP[route]}</p>
      </section>
      <p className="small muted">Claude 앱이나 iOS를 업데이트한 뒤 Claude가 잘 열리지 않으면 테스트를 다시 해 주세요.</p>
      <button type="button" className="btn purple block" onClick={() => goBack('/settings')}>
        완료
      </button>
      <button type="button" className="btn ghost block" onClick={onRestart}>
        <Icon name="refresh" /> 다시 테스트
      </button>
    </div>
  );
}
