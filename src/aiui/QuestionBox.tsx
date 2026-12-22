// 질문함 (SPEC §3.13 item 5): prompts saved while offline (AskClaudeLink stores them as requests whose
// context starts with "offline:"). Each one is rebuilt into a hand-off link from its saved full text.
import { useMemo } from 'react';
import type { ContentRequest } from '../types/state';
import { useStore } from '../state/store';
import { fitPrompt } from '../ai/handoff';
import { toast } from '../components/ui';
import { confirmSheet } from '../components/common';
import { AskClaudeLink, CopyButton, useOnline } from '../components/AskClaude';
import { Icon } from '../components/Icon';
import { isOfflineQuestion, offlineContext, promptTitle, whenLabel } from './helpers';

export function QuestionBox() {
  const requests = useStore((s) => s.requests);
  const online = useOnline();
  // newest first; sent questions stay in place (marked) so a tapped link is never unmounted mid-tap
  const questions = useMemo(() => requests.filter(isOfflineQuestion).sort((a, b) => b.at - a.at), [requests]);
  const sent = questions.filter((q) => q.done);

  const clearSent = async () => {
    const ok = await confirmSheet({ title: `보낸 질문 ${sent.length}개를 지울까요?`, body: '질문함에서만 지워져요.', ok: '지우기', tone: 'bad' });
    if (!ok) return;
    const { removeRequest } = useStore.getState();
    for (const q of sent) removeRequest(q.id);
    toast('지웠어요');
  };

  if (!questions.length) {
    return (
      <p className="card flat small muted ai-hint">
        <Icon name="info" /> 오프라인일 때 Claude 버튼을 누르면 질문이 여기에 저장돼요. 연결되면 여기서 바로 열 수 있어요.
      </p>
    );
  }

  return (
    <section className="stack" aria-label="질문함">
      {!online && (
        <p className="small muted ai-hint">
          <Icon name="info" /> 지금은 오프라인이에요. 연결되면 Claude에서 열 수 있어요.
        </p>
      )}
      <div className="list">
        {questions.map((q) => (
          <QuestionRow key={q.id} q={q} online={online} />
        ))}
      </div>
      {sent.length > 0 && (
        <button type="button" className="btn text" onClick={() => void clearSent()}>
          <Icon name="trash" /> 보낸 질문 {sent.length}개 지우기
        </button>
      )}
    </section>
  );
}

function QuestionRow({ q, online }: { q: ContentRequest; online: boolean }) {
  const maxUrlLen = useStore((s) => s.settings.claude.maxUrlLen);
  // the saved text is already a complete prompt: identity render, nothing to shrink
  const fitted = useMemo(() => fitPrompt((v) => v.text, { text: q.text }, [], maxUrlLen), [q.text, maxUrlLen]);
  const context = offlineContext(q);

  const remove = async () => {
    const ok = await confirmSheet({ title: '이 질문을 지울까요?', body: promptTitle(q.text), ok: '지우기', tone: 'bad' });
    if (ok) useStore.getState().removeRequest(q.id);
  };

  return (
    <div className={`ai-req ai-question ${q.done ? 'done' : ''}`}>
      <div className="ai-req-main stack ai-tight">
        <div className="row wrap ai-req-meta">
          {q.done ? <span className="pill ok">보냄</span> : <span className="pill purple">보내기 전</span>}
          <span className="tiny muted">{whenLabel(q.at)}</span>
        </div>
        <div className="h3">{promptTitle(q.text)}</div>
        {context && <p className="tiny muted">{context}</p>}
        <details className="ai-details">
          <summary>내용 보기</summary>
          <pre className="ai-pre">{q.text}</pre>
        </details>
        <div className="row wrap">
          {online ? (
            <AskClaudeLink
              fitted={fitted}
              label={q.done ? '다시 열기' : 'Claude에서 열기'}
              className={`btn ${q.done ? 'ghost' : 'purple'}`}
              context={context}
              onHandoff={() => {
                if (!q.done) useStore.getState().updateRequest(q.id, { done: true });
              }}
            />
          ) : (
            <CopyButton text={q.text} label="복사하기" />
          )}
        </div>
      </div>
      <div className="ai-req-actions">
        <button type="button" className="icon-btn" aria-label="지우기" onClick={() => void remove()}>
          <Icon name="trash" />
        </button>
      </div>
    </div>
  );
}
