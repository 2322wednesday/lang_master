// AI hub #/ai (SPEC §3.13): free question, role-plays, mistake explanations, notes for Claude Code,
// the offline 질문함 and the Claude connection status. Every Claude action is a hand-off to the Claude app
// (prefilled prompt + clipboard); nothing is sent from here.
import { useMemo } from 'react';
import type { Lang } from '../types/content';
import { hashQuery, type Route } from '../lib/router';
import { useStore } from '../state/store';
import { TopBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { AskPanel } from '../aiui/AskPanel';
import { RoleplayList } from '../aiui/RoleplayList';
import { ClaudeCodePanel } from '../aiui/ClaudeCodePanel';
import { QuestionBox } from '../aiui/QuestionBox';
import { ClaudeStatus } from '../aiui/ClaudeStatus';
import { isOfflineQuestion } from '../aiui/helpers';

const QBOX_ID = 'ai-qbox';

export default function AiHub({ route }: { route: Route }) {
  // "#/ai?lang=en" preselects the language of the question box
  const initialLang = useMemo<Lang | undefined>(() => {
    const q = hashQuery().get('lang');
    return q === 'en' || q === 'ja' ? q : undefined;
  }, [route]);
  const openMistakes = useStore((s) => s.mistakes.filter((m) => !m.cleared).length);
  const waitingQuestions = useStore((s) => s.requests.filter((r) => isOfflineQuestion(r) && !r.done).length);

  return (
    <div className="ai-screen">
      <TopBar title="Claude와 연습" back="/practice" />
      <div className="stack">
        <header className="ai-hero">
          <span className="ai-icon big" aria-hidden="true">
            <Icon name="sparkles" />
          </span>
          <div className="grow">
            <div className="h2">Claude와 연습</div>
            <p className="small muted">질문, 롤플레이, 오답 해설을 Claude 앱에서 이어서 해요. 보내기를 누르기 전에는 아무것도 전송되지 않아요.</p>
          </div>
        </header>

        {waitingQuestions > 0 && (
          <button type="button" className="card tap ai-banner" onClick={() => document.getElementById(QBOX_ID)?.scrollIntoView({ block: 'start' })}>
            <Icon name="chat" /> 질문함에 보내지 않은 질문이 {waitingQuestions}개 있어요
          </button>
        )}

        <AskPanel initialLang={initialLang} key={initialLang ?? 'default'} />

        <h2 className="section-title">롤플레이</h2>
        <RoleplayList />

        <h2 className="section-title">오답 해설</h2>
        <a className="card tap ai-row-card" href="#/notes">
          <span className="ai-icon" aria-hidden="true">
            <Icon name="pen" />
          </span>
          <span className="grow">
            <span className="h3 ai-block">오답 노트에서 해설 받기</span>
            <span className="small muted ai-block">
              {openMistakes > 0 ? `복습할 오답 ${openMistakes}개 · 한꺼번에 Claude에게 물어볼 수 있어요` : '틀린 문제가 생기면 여기서 Claude에게 물어볼 수 있어요'}
            </span>
          </span>
          <span className="chev" aria-hidden="true">
            <Icon name="chev" size={20} />
          </span>
        </a>

        <h2 className="section-title">Claude Code에 요청하기</h2>
        <ClaudeCodePanel />

        <h2 className="section-title" id={QBOX_ID}>
          질문함
        </h2>
        <QuestionBox />

        <h2 className="section-title">Claude 연결</h2>
        <ClaudeStatus />
      </div>
    </div>
  );
}
