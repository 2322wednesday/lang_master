// "Claude에게 묻기" hand-off UI (docs/research/claude-handoff.md, Recommendations 1 & 4).
// <AskClaudeLink> is a real <a href> (no target, no preventDefault) so iOS can open the Claude app
// through the universal link; the prompt is copied in the same tap. <HandoffHost> (mounted once in
// App) renders the fallback sheet, the return snackbar and the first-use explainer.
import { useEffect, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { claudeNewChatUrl, copyNow, safariUrl, shareText, watchHandoff, type Fitted } from '../ai/handoff';
import { useStore } from '../state/store';
import { navigate } from '../lib/router';
import { Sheet, toast } from './ui';
import { Icon } from './Icon';

/** The first-use explainer holds the tapped hand-off until the learner continues from the sheet. */
interface PendingHandoff {
  fitted: Fitted;
  /** the caller's onHandoff (e.g. role-play check-in, 질문함 "보냄"): runs when the hand-off starts from the sheet */
  onDone?: () => void;
}

interface HandoffState {
  sheet: Fitted | null;
  snackbar: Fitted | null;
  explainer: PendingHandoff | null;
  openSheet(f: Fitted): void;
  openSnackbar(f: Fitted): void;
  openExplainer(f: Fitted, onDone?: () => void): void;
  close(): void;
}

let snackTimer: ReturnType<typeof setTimeout> | undefined;
export const useHandoff = create<HandoffState>()((set) => ({
  sheet: null,
  snackbar: null,
  explainer: null,
  openSheet: (f) => set({ sheet: f, snackbar: null }),
  openSnackbar: (f) => {
    clearTimeout(snackTimer);
    set({ snackbar: f });
    snackTimer = setTimeout(() => set({ snackbar: null }), 8000);
  },
  openExplainer: (fitted, onDone) => set({ explainer: { fitted, onDone } }),
  close: () => set({ sheet: null, snackbar: null, explainer: null }),
}));

export function useOnline(): boolean {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function copyToast(f: Fitted, ok: boolean, route: string) {
  toast(
    !ok
      ? '복사에 실패했어요 · 아래 메뉴에서 다시 복사해 주세요'
      : f.urlPrompt === null || route === 'copy'
        ? '프롬프트를 복사했어요 — Claude 입력창을 길게 눌러 붙여넣기'
        : f.shortened
          ? '길어서 일부만 채웠어요 — 전체 내용은 복사돼 있어요'
          : '프롬프트를 복사했어요 — Claude에서 확인 후 보내기를 눌러 주세요',
    3200,
  );
}

/** Claude came to the front (the page was hidden soon after the tap): the run of failed hand-offs ends. */
function resetFailsWhenLeaving(ms = 2500) {
  const onVis = () => {
    if (document.visibilityState !== 'hidden') return;
    stop();
    const st = useStore.getState();
    if (st.settings.claude.fails) st.setSettings({ claude: { ...st.settings.claude, fails: 0 } });
  };
  const timer = setTimeout(() => stop(), ms);
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVis);
  };
  document.addEventListener('visibilitychange', onVis);
}

/** Call synchronously inside the tap that follows a Claude link. */
export function startHandoff(f: Fitted, onDone?: () => void) {
  const route = useStore.getState().settings.claude.route;
  void copyNow(f.full).then((ok) => copyToast(f, ok, route));
  watchHandoff(
    () => {
      // still here: Claude did not open (settings.claude.fails counts these in a row)
      const st = useStore.getState();
      const fails = (st.settings.claude.fails ?? 0) + 1;
      st.setSettings({ claude: { ...st.settings.claude, fails } });
      useHandoff.getState().openSheet(f);
    },
    () => useHandoff.getState().openSnackbar(f),
  );
  resetFailsWhenLeaving();
  onDone?.();
}

export interface AskClaudeProps {
  fitted: Fitted;
  label?: ReactNode;
  className?: string;
  /** shown in 질문함 when saved offline, e.g. "ja-u03 · 水" */
  context?: string;
  /** called after the hand-off started (e.g. counters) */
  onHandoff?: () => void;
}

/** The Claude button. Renders an anchor online, a copy-and-save button offline. */
export function AskClaudeLink({ fitted, label = 'Claude에게 물어보기', className = 'btn purple', context, onHandoff }: AskClaudeProps) {
  const claude = useStore((s) => s.settings.claude);
  const online = useOnline();
  if (!online) {
    return (
      <button
        type="button"
        className={className}
        onClick={() => {
          void copyNow(fitted.full);
          useStore.getState().addRequest('question', fitted.full, `offline:${context ?? ''}`);
          toast('오프라인이에요 · 질문함에 저장하고 복사해 뒀어요', 3200);
        }}
      >
        <Icon name="sparkles" /> {label}
      </button>
    );
  }
  const href = claudeNewChatUrl(fitted.urlPrompt, claude.route);
  return (
    <a
      href={href}
      className={className}
      rel="noopener"
      onClick={(e) => {
        if (!claude.explained) {
          // one-time explainer: the sheet holds the real link (and this tap's onHandoff)
          e.preventDefault();
          useHandoff.getState().openExplainer(fitted, onHandoff);
          return;
        }
        startHandoff(fitted, onHandoff);
      }}
    >
      <Icon name="sparkles" /> {label}
    </a>
  );
}

/** Copy-only button (Claude Code messages, JSON). */
export function CopyButton({ text, label = '복사하기', done = '복사했어요', className = 'btn ghost' }: { text: string | (() => string); label?: ReactNode; done?: string; className?: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        const t = typeof text === 'function' ? text() : text;
        void copyNow(t).then((ok) => toast(ok ? done : '복사에 실패했어요. 길게 눌러 직접 복사해 주세요.'));
      }}
    >
      <Icon name="copy" /> {label}
    </button>
  );
}

/** Mounted once in App: fallback sheet, return snackbar, first-use explainer. */
export function HandoffHost() {
  const { sheet, snackbar, explainer, close, openSheet } = useHandoff();
  const claude = useStore((s) => s.settings.claude);
  return (
    <>
      <Sheet open={!!explainer} onClose={close} label="Claude 안내">
        {explainer && (
          <div className="stack">
            <div className="h3">Claude 앱에서 이어서 해요</div>
            <p className="small">
              Claude 화면에 '링크로 채워진 프롬프트' 주의 문구가 보일 수 있어요. Lang Master가 만든 질문이니 내용을 확인하고 보내기를 누르면 돼요.
              보내기 전에는 아무것도 전송되지 않아요.
            </p>
            <p className="small muted">질문은 클립보드에도 복사돼요. 입력창이 비어 있으면 길게 눌러 붙여넣기 하세요.</p>
            <a
              className="btn purple block"
              href={claudeNewChatUrl(explainer.fitted.urlPrompt, claude.route)}
              rel="noopener"
              onClick={() => {
                useStore.getState().setSettings({ claude: { ...useStore.getState().settings.claude, explained: true } });
                const { fitted, onDone } = explainer;
                close();
                startHandoff(fitted, onDone);
              }}
            >
              <Icon name="sparkles" /> 확인했어요, Claude 열기
            </a>
            {!claude.testedAt && (
              <button
                type="button"
                className="btn text"
                onClick={() => {
                  close();
                  navigate('/claude-test');
                }}
              >
                먼저 Claude 연결 테스트 하기
              </button>
            )}
          </div>
        )}
      </Sheet>

      <Sheet open={!!sheet} onClose={close} label="Claude가 열리지 않았나요?">
        {sheet && (
          <div className="stack">
            <div className="h3">Claude가 열리지 않았나요?</div>
            <p className="small">질문 내용은 이미 복사해 두었어요.</p>
            <a className="btn purple block" href={claudeNewChatUrl(sheet.urlPrompt, 'scheme')} onClick={() => close()}>
              <Icon name="external" /> Claude 앱으로 열기
            </a>
            {'share' in navigator && (
              <button type="button" className="btn ghost block" onClick={() => void shareText(sheet.full).then(() => close())}>
                <Icon name="share" /> 공유 시트로 보내기
              </button>
            )}
            {claude.safariOk !== false && (
              <a className="btn ghost block" href={safariUrl(sheet.urlPrompt)} onClick={() => close()}>
                <Icon name="external" /> Safari에서 열기
              </a>
            )}
            <button
              type="button"
              className="btn ghost block"
              onClick={() => void copyNow(sheet.full).then((ok) => toast(ok ? '다시 복사했어요' : '복사에 실패했어요'))}
            >
              <Icon name="copy" /> 다시 복사하기
            </button>
            {(claude.fails ?? 0) >= 2 && (
              // the fallback sheet opened twice in a row: (re)run the connection test (SPEC §4)
              <div className="card flat stack">
                <p className="small">
                  {claude.testedAt
                    ? 'Claude가 연달아 열리지 않았어요. 앱이 업데이트되면 여는 방법이 바뀔 수 있어요. 연결 테스트를 다시 하면 지금 맞는 방법으로 맞춰 둘게요.'
                    : 'Claude가 연달아 열리지 않았어요. 연결 테스트를 해 두면 이 휴대폰에 가장 잘 맞는 방법으로 열어요.'}
                </p>
                <button
                  type="button"
                  className="btn ghost block"
                  onClick={() => {
                    close();
                    navigate('/claude-test');
                  }}
                >
                  <Icon name="refresh" /> {claude.testedAt ? '연결 테스트 다시 하기' : '연결 테스트 하기'}
                </button>
              </div>
            )}
            <p className="small muted">로그인 화면이 열렸다면 닫고 Claude 앱을 직접 연 뒤, 입력창을 길게 눌러 '붙여넣기' 하세요.</p>
            <p className="small muted">링크가 계속 웹으로 열리면: 메모 앱에 https://claude.ai/new 를 붙여넣고 길게 눌러 'Claude에서 열기'를 고르세요. 다음부터는 앱으로 열려요.</p>
          </div>
        )}
      </Sheet>

      {snackbar && !sheet && (
        <div className="toast snackbar" role="status">
          <span>Claude에 질문이 안 들어갔나요?</span>
          <button type="button" className="btn text" onClick={() => openSheet(snackbar)}>
            다른 방법으로 열기
          </button>
        </div>
      )}
    </>
  );
}
