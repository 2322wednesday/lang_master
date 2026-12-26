// 설정 › 홈 화면 위젯 (docs/SPEC.md §3.22): connects the app with the iPhone widget that shows the streak. Says what is
// sent and where before anything is sent; the token goes from GitHub's page through one paste into lib/widgetLink.ts.
import { useEffect, useId, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import {
  codeIn,
  connectWidget,
  disconnectWidget,
  needsLearner,
  newTokenUrl,
  sendNow,
  tokenIn,
  useWidgetLink,
  waitingToken,
  type ConnectError,
  type Problem,
} from '../lib/widgetLink';
import { toast } from '../components/ui';
import { confirmSheet } from '../components/common';
import { Icon } from '../components/Icon';
import { SettingsGroup } from './controls';
import { kstClock } from './stats';

/** 'need-token': the code of the file came first, or its token was forgotten when the app was closed */
type FormError = ConnectError | 'need-token';

const FORM_ERROR: Record<FormError, string> = {
  'not-a-token': "토큰이 아닌 것 같아요. GitHub에서 'github_pat_'로 시작하는 글자를 통째로 복사해 주세요.",
  'not-a-code': '코드를 알아볼 수 없어요. 받은 코드를 그대로 붙여넣어 주세요.',
  'need-code':
    '이 토큰으로는 위젯 파일이 보이지 않아요. Claude Code에서 받은 위젯 코드를 복사해서 붙여넣어 주세요. 다른 GitHub 계정에서 만든 토큰이라면 위젯 파일이 있는 계정의 토큰으로 바꿔 주세요.',
  'need-token':
    '위젯 코드는 받았어요. 이제 토큰이 필요해요. 앱이 닫히면 토큰은 남지 않으니, 1번에서 새로 만들어 붙여넣어 주세요.',
  auth: 'GitHub가 이 토큰을 받지 않았어요. 토큰을 새로 만들어 다시 붙여넣어 주세요.',
  gone: '위젯 파일에 쓸 수 없어요. 위젯 코드가 맞는지, 위젯 파일이 있는 GitHub 계정의 토큰인지 확인해 주세요.',
  offline: 'GitHub에 연결하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.',
  busy: 'GitHub가 지금 응답하지 않아요. 잠시 뒤 다시 눌러 주세요.',
  storage: '토큰을 이 휴대폰에 저장하지 못했어요. 앱을 완전히 닫았다가 다시 열고 한 번 더 붙여넣어 주세요.',
};

const PROBLEM: Record<Problem, string> = {
  auth: 'GitHub가 토큰을 더는 받지 않아요. 토큰을 새로 만들어 아래에 붙여넣어 주세요.',
  gone: "GitHub에서 위젯 파일을 찾지 못했어요. Claude Code에 위젯 파일을 다시 만들어 달라고 한 뒤 '지금 보내기'를 눌러 주세요. 그래도 안 되면 아래에서 새 토큰으로 다시 연결해 주세요.",
  offline: 'GitHub에 연결하지 못해서 아직 보내지 못했어요. 연결되면 저절로 보내요.',
  busy: 'GitHub가 응답하지 않아 아직 보내지 못했어요. 조금 뒤 저절로 다시 보내요.',
};

const inputProps = { type: 'text', autoComplete: 'off', autoCapitalize: 'off', autoCorrect: 'off', spellCheck: false } as const;

/** The two steps: make a token on GitHub's page, paste it here. */
function Connect() {
  const id = useId();
  const [token, setToken] = useState(waitingToken);
  const [askCode, setAskCode] = useState(token !== ''); // once asked for, the field of the code stays
  const [code, setCode] = useState('');
  const [error, setError] = useState<FormError | null>(token ? 'need-code' : null); // back on this screen: what is still missing
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  const [canPaste] = useState(() => typeof navigator !== 'undefined' && !!navigator.clipboard?.readText);
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);

  const fail = (e: FormError) => {
    setTries((n) => n + 1); // the same message once more is announced again
    setError(e);
  };

  /**
   * The code in a pasted text without a token. Before the app has asked for it, only what looks like our code counts:
   * a link to a Notion page or a commit has such digits too.
   */
  const codeOf = (text: string) =>
    !tokenIn(text) && (askCode || /^\s*(?:[0-9a-f]{20}|[0-9a-f]{32})\s*$|gist|코드/i.test(text)) ? codeIn(text) : null;
  /** false: its token is still missing */
  const keepCode = (found: string): boolean => {
    setAskCode(true);
    setCode(found);
    if (tokenIn(token)) return true;
    fail('need-token');
    return false;
  };

  const connect = async (text: string, codeText = code) => {
    setBusy(true);
    setError(null);
    const r = await connectWidget(text, codeText.trim() ? codeText : undefined);
    setBusy(false);
    if (r.ok) {
      setToken('');
      setCode('');
      toast('위젯과 연결했어요');
      // the card that comes now is much lower than these steps: without this the screen shows what stands below it
      requestAnimationFrame(() => document.getElementById('widget')?.scrollIntoView?.({ block: 'start' }));
    } else if (r.error !== 'cut') {
      if (!here.current) toast('위젯과 연결하지 못했어요. 설정 › 홈 화면 위젯에서 다시 해 주세요.', 5000); // the learner went on meanwhile
      setToken(r.error === 'not-a-token' ? waitingToken() : text); // kept for the second try
      if (r.error === 'need-code') setAskCode(true);
      fail(r.error);
    }
  };

  const paste = () => {
    navigator.clipboard.readText().then(
      (text) => {
        const found = codeOf(text); // the code comes by the same button, also before its token
        if (found && !keepCode(found)) return;
        void (found || (askCode && !tokenIn(text)) ? connect(token, text) : connect(text));
      },
      () => toast('복사한 내용을 읽지 못했어요. 아래 칸을 길게 눌러 붙여넣어 주세요.', 3500),
    );
  };

  /** A pasted token or code goes into its own field, in place of what is there: side by side, two would be read as one. */
  const pasteOver = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    const pasted = tokenIn(text);
    const found = codeOf(text);
    if (!pasted && !found) return;
    e.preventDefault();
    if (pasted) setToken(pasted);
    if (found) keepCode(found);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (token.trim() && !busy) void connect(token);
  };

  return (
    <>
      <div className="me-row stacked">
        <span className="me-row-text">
          <span className="me-row-title">1. GitHub에서 토큰 만들기</span>
          <span className="me-row-desc">
            토큰은 앱이 내 GitHub 파일에 적을 때 쓰는 비밀번호 같은 글자예요. 이름과 권한이 채워진 화면이 열리면 맨 아래 Generate token을 누르고, 나온 글자를 복사해서 돌아오세요. 이 토큰으로는 GitHub의 메모 파일인 Gist만 다룰 수 있어요.
          </span>
        </span>
        <a
          className="btn ghost block"
          href={newTokenUrl(Date.now())}
          onClick={(e) => (e.currentTarget.href = newTokenUrl(Date.now()))}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="external" size={20} /> GitHub 열기
        </a>
      </div>
      <form className="me-row stacked" onSubmit={submit}>
        <span className="me-row-text">
          <span className="me-row-title">2. 복사한 토큰 붙여넣기</span>
          <span className="me-row-desc">이 휴대폰에만 저장하고, 백업 파일에도 넣지 않아요. 채팅창에는 붙여넣지 마세요.</span>
        </span>
        {error && (
          <p key={tries} className="me-note warn me-again" role="alert">
            <Icon name="alert" size={18} />
            <span>{FORM_ERROR[error]}</span>
          </p>
        )}
        {canPaste && (
          <button type="button" className="btn ok block" onClick={paste} disabled={busy}>
            <Icon name="copy" size={20} /> {busy ? '연결하는 중…' : '붙여넣고 연결하기'}
          </button>
        )}
        <label className="field" htmlFor={`${id}-token`}>
          <span className="me-row-desc">{canPaste && !askCode ? '또는 여기에 붙여넣기' : '토큰'}</span>
          <input
            {...inputProps}
            id={`${id}-token`}
            className="input"
            value={token}
            placeholder="github_pat_…"
            onPaste={pasteOver}
            onChange={(e) => setToken(e.currentTarget.value)}
          />
        </label>
        {askCode && (
          <label className="field" htmlFor={`${id}-code`}>
            <span className="me-row-desc">위젯 코드</span>
            <input
              {...inputProps}
              id={`${id}-code`}
              className="input"
              value={code}
              onPaste={pasteOver}
              onChange={(e) => setCode(e.currentTarget.value)}
            />
          </label>
        )}
        {(askCode || token.trim() !== '' || !canPaste) && (
          <button type="submit" className="btn ok block" disabled={busy || !token.trim()}>
            {busy ? '연결하는 중…' : '연결하기'}
          </button>
        )}
      </form>
    </>
  );
}

function Connected() {
  const { sentAt, problem, sending } = useWidgetLink();
  const stuck = needsLearner(problem);
  const send = () => {
    void sendNow().then((ok) => toast(ok ? '위젯에 보냈어요' : '보내지 못했어요'));
  };
  const cut = async () => {
    const sure = await confirmSheet({
      title: '위젯 연결을 끊을까요?',
      body: (
        <span className="me-words">
          이 휴대폰에서 토큰을 지우고 GitHub 파일도 비워요. 다시 연결하려면 토큰을 새로 만들어야 해요. 학습 기록은 그대로예요.
          <br />
          <br />
          GitHub에는 토큰과 파일의 예전 내용이 남아요. 그것까지 없애려면 GitHub에서 토큰과 Gist를 지워 주세요. Gist를 지우면 위젯은 새로 만들어야 해요.
        </span>
      ),
      ok: '연결 끊기',
      tone: 'bad',
    });
    if (!sure) return;
    try {
      const { told } = await disconnectWidget();
      if (await told) toast('위젯 연결을 끊었어요');
      else toast('연결을 끊었어요. GitHub 파일은 비우지 못했어요.', 3500);
    } catch {
      toast('연결을 끊지 못했어요. 앱을 완전히 닫았다가 다시 열고 시도해 주세요.', 3500);
    }
  };
  return (
    <div className="me-row stacked">
      <span className="me-row-text">
        <span className="me-row-title">{stuck ? '위젯이 멈춰 있어요' : '위젯과 연결됐어요'}</span>
        <span className="me-row-desc">{sentAt ? `마지막으로 보낸 때: ${kstClock(sentAt)}` : '아직 보내지 않았어요.'}</span>
      </span>
      {problem && (
        <p className={`me-note ${stuck ? 'warn' : ''}`} role="status">
          <Icon name={stuck ? 'alert' : 'info'} size={18} />
          <span>{PROBLEM[problem]}</span>
        </p>
      )}
      {!stuck && (
        <p className="me-row-desc">
          연속 기록이 바뀔 때마다 저절로 보내요. 보통 그날 첫 레슨이나 복습을 마쳤을 때예요. 위젯은 보통 15분에서 1시간 안에 바뀌고, 위젯의 새로고침(작은 위젯은 치즈냥이)을 누르면 바로 바뀌어요.
        </p>
      )}
      <button type="button" className="btn ghost block" onClick={send} disabled={sending}>
        <Icon name="refresh" size={20} /> {sending ? '보내는 중…' : '지금 보내기'}
      </button>
      <button type="button" className="btn text" onClick={() => void cut()}>
        연결 끊기
      </button>
    </div>
  );
}

export function WidgetSection({ highlight }: { highlight?: boolean }) {
  const { status, problem } = useWidgetLink();
  if (status === 'loading') return null;
  const on = status === 'on';
  return (
    <SettingsGroup
      title="홈 화면 위젯"
      id="widget"
      className={`me-widget ${highlight ? 'flash' : ''}`}
      footer="위젯은 Claude 앱에 있어요: 홈 화면 길게 누르기 › 편집 › 위젯 추가 › Claude › 옆으로 넘겨 위젯 크기 고르기 › 위젯 추가 › 선택 › Lang Master 연속 학습. 처음에는 Claude 앱에서 '허용'도 눌러 주세요."
    >
      {on ? (
        <Connected />
      ) : (
        <div className="me-row stacked">
          <span className="me-row-text">
            <span className="me-row-title">연속 학습 위젯</span>
            <span className="me-row-desc">
              연속 학습일과 치즈냥이를 iPhone 홈 화면에서 봐요. 위젯은 앱 속 기록을 직접 읽을 수 없어서, 연결하면 앱이 내 GitHub 계정의 파일 하나에 아래 내용만 적고 위젯이 그 파일을 읽어요.
            </span>
          </span>
          <dl className="me-kv wide">
            <dt>보내요</dt>
            <dd>연속 학습일, 최고 연속, 보호권, 최근 6주의 공부한 날, 치즈냥이 단계, 스킨</dd>
            <dt>안 보내요</dt>
            <dd>이름, XP, 배운 내용, 소개 글</dd>
          </dl>
          <p className="me-note">
            <Icon name="info" size={18} />
            <span>파일은 주소를 아는 사람만 볼 수 있어요. 검색이나 내 GitHub 프로필에는 나오지 않아요. 예전에 보낸 내용도 보낸 시각과 함께 남아요.</span>
          </p>
        </div>
      )}
      {(!on || needsLearner(problem)) && <Connect />}
    </SettingsGroup>
  );
}
