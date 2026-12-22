// "Claude Code에 요청하기" (SPEC §3.13 item 4): notes for Claude Code (content requests / questions about
// the app) kept on the device, and one copy button with every open note plus a progress summary.
// The message is built ahead of the tap (iOS only allows clipboard writes synchronously inside it).
import { useMemo, useState } from 'react';
import type { ContentRequest } from '../types/state';
import { useStore } from '../state/store';
import { findUnitMeta, manifest } from '../lib/content';
import { leechIds } from '../engine/plan';
import { claudeCodeMessage } from '../ai/requests';
import { LANG_NAME } from '../ai/templates';
import { toast } from '../components/ui';
import { Chips, confirmSheet } from '../components/common';
import { CopyButton } from '../components/AskClaude';
import { Icon } from '../components/Icon';
import { clip, isOfflineQuestion, whenLabel } from './helpers';
import { useItemNames } from './useItemNames';

type Kind = ContentRequest['kind'];
const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: 'request', label: '요청' },
  { value: 'question', label: '질문' },
];
const PLACEHOLDER: Record<Kind, string> = {
  request: '예: 3단원 단어로 듣기 문제를 더 만들어 줘',
  question: '예: 단어장 진도를 하루에 몇 개씩 나누면 좋을까?',
};
const NAME_IDS_MAX = 60;
const RECENT_MS = 7 * 86_400_000;

export function ClaudeCodePanel() {
  const requests = useStore((s) => s.requests);
  const cards = useStore((s) => s.cards);
  const mistakes = useStore((s) => s.mistakes);
  const progress = useStore((s) => s.progress);
  const stats = useStore((s) => s.stats);
  const settings = useStore((s) => s.settings);

  const notes = useMemo(() => requests.filter((r) => !isOfflineQuestion(r)), [requests]);
  /** oldest first: the message numbers them in the order they were written */
  const open = useMemo(() => notes.filter((r) => !r.done).sort((a, b) => a.at - b.at), [notes]);
  const done = useMemo(() => notes.filter((r) => r.done).sort((a, b) => b.at - a.at), [notes]);

  // weak cards and recent mistakes are listed by name in the progress summary
  const nameIds = useMemo(() => {
    const since = Date.now() - RECENT_MS;
    const fromMistakes = mistakes.filter((m) => !m.cleared && m.at >= since && m.itemId).map((m) => m.itemId as string);
    return [...new Set([...leechIds(cards), ...fromMistakes])].slice(0, NAME_IDS_MAX);
  }, [cards, mistakes]);
  const names = useItemNames(nameIds);

  const message = useMemo(
    () => claudeCodeMessage(manifest, useStore.getState().snapshot(), open, { names }),
    // snapshot() reads the store directly; these are the slices the summary depends on
    [open, names, cards, mistakes, progress, stats, settings],
  );

  const markAllDone = async () => {
    const ok = await confirmSheet({
      title: '보낸 요청을 완료로 옮길까요?',
      body: `요청 ${open.length}개가 '완료한 요청'으로 옮겨져요. 언제든 다시 열 수 있어요.`,
      ok: '완료로 옮기기',
    });
    if (!ok) return;
    const { updateRequest } = useStore.getState();
    for (const r of open) updateRequest(r.id, { done: true });
    toast('완료로 옮겼어요');
  };

  return (
    <section className="card stack ai-code" aria-label="Claude Code에 요청하기">
      <p className="small muted">
        더 연습하고 싶은 내용이나 고칠 점을 적어 두세요. 한꺼번에 복사해서 Claude Code에 붙여넣으면 앱에 반영하고 다시 배포해 줘요.
      </p>
      <RequestComposer />

      {open.length > 0 ? (
        <div className="list" aria-label="보낼 요청">
          {open.map((r) => (
            <RequestRow key={r.id} r={r} />
          ))}
        </div>
      ) : (
        <p className="small muted ai-hint">
          <Icon name="info" /> 적어 둔 요청이 없어도 괜찮아요. 학습 현황만 보내도 다음에 필요한 연습을 제안받을 수 있어요.
        </p>
      )}

      <CopyButton text={message} label="보낼 내용 복사" done="복사했어요 — Claude Code에 붙여넣어 주세요" className="btn purple block" />
      <details className="ai-details">
        <summary>보낼 내용 미리 보기</summary>
        <pre className="ai-pre">{message}</pre>
      </details>
      {open.length > 0 && (
        <button type="button" className="btn text" onClick={() => void markAllDone()}>
          <Icon name="check" /> 보낸 요청을 완료로 옮기기
        </button>
      )}

      {done.length > 0 && (
        <details className="ai-details">
          <summary>완료한 요청 {done.length}개</summary>
          <div className="list">
            {done.map((r) => (
              <RequestRow key={r.id} r={r} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function RequestComposer() {
  const lastUnit = useStore((s) => s.progress.lastUnit);
  const langOrder = useStore((s) => s.settings.langOrder);
  const [kind, setKind] = useState<Kind>('request');
  const [text, setText] = useState('');
  const [context, setContext] = useState('');

  const contextOptions = useMemo(() => {
    const opts = [{ value: '', label: '단원 없이' }];
    for (const lang of langOrder) {
      const id = lastUnit[lang];
      if (id) opts.push({ value: id, label: `${LANG_NAME[lang]} · ${findUnitMeta(id)?.title ?? id}` });
    }
    return opts;
  }, [lastUnit, langOrder]);

  const add = () => {
    const t = text.trim();
    if (!t) return;
    useStore.getState().addRequest(kind, t, context || undefined);
    setText('');
    toast(kind === 'question' ? '질문을 적어 두었어요' : '요청을 적어 두었어요');
  };

  return (
    <div className="stack ai-composer">
      <Chips value={kind} options={KIND_OPTIONS} onChange={setKind} />
      <textarea
        className="textarea"
        aria-label={kind === 'question' ? 'Claude Code에 할 질문' : 'Claude Code에 할 요청'}
        placeholder={PLACEHOLDER[kind]}
        value={text}
        rows={3}
        onChange={(e) => setText(e.target.value)}
      />
      {contextOptions.length > 1 && (
        <div className="stack ai-tight">
          <span className="tiny muted">관련 단원 (선택)</span>
          <Chips value={context} options={contextOptions} onChange={setContext} />
        </div>
      )}
      <button type="button" className="btn ghost block" disabled={!text.trim()} onClick={add}>
        <Icon name="plus" /> 추가
      </button>
    </div>
  );
}

function RequestRow({ r }: { r: ContentRequest }) {
  const unit = r.context ? findUnitMeta(r.context) : undefined;
  const toggle = () => {
    useStore.getState().updateRequest(r.id, { done: !r.done });
    toast(r.done ? '다시 보낼 목록에 넣었어요' : '완료로 옮겼어요');
  };
  const remove = async () => {
    const ok = await confirmSheet({ title: '이 메모를 지울까요?', body: clip(r.text, 80), ok: '지우기', tone: 'bad' });
    if (ok) useStore.getState().removeRequest(r.id);
  };
  return (
    <div className={`ai-req ${r.done ? 'done' : ''}`}>
      <div className="ai-req-main">
        <div className="row wrap ai-req-meta">
          <span className={`pill ${r.kind === 'question' ? 'purple' : ''}`}>{r.kind === 'question' ? '질문' : '요청'}</span>
          <span className="tiny muted">{whenLabel(r.at)}</span>
        </div>
        <p className="ai-req-text">{r.text}</p>
        {r.context && (
          <p className="tiny muted">
            <Icon name="tag" /> {unit ? `${unit.title} (${r.context})` : r.context}
          </p>
        )}
      </div>
      <div className="ai-req-actions">
        <button type="button" className="icon-btn" aria-label={r.done ? '다시 보낼 목록에 넣기' : '완료로 표시'} onClick={toggle}>
          <Icon name={r.done ? 'undo' : 'check'} />
        </button>
        <button type="button" className="icon-btn" aria-label="지우기" onClick={() => void remove()}>
          <Icon name="trash" />
        </button>
      </div>
    </div>
  );
}
