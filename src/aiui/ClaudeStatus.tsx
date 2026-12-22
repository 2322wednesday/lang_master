// "Claude 연결" status card: how hand-offs open Claude on this iPhone (settings.claude, written by the
// connection test at #/claude-test) and a link to (re)run the test. Reusable by other screens.
import type { ClaudeRoute } from '../ai/handoff';
import { MAX_URL_LEN_DEFAULT } from '../ai/handoff';
import { useStore } from '../state/store';
import { dayKey, diffDays } from '../lib/dates';
import { Icon } from '../components/Icon';
import { whenLabel } from './helpers';

/** Rerun suggestion after this many days (research Recommendation 2). */
export const RETEST_DAYS = 60;

export const ROUTE_LABEL: Record<ClaudeRoute, string> = {
  universal: '기본 링크로 열기',
  scheme: 'Claude 앱 링크로 열기',
  copy: '복사해서 붙여넣기',
};

export const ROUTE_HELP: Record<ClaudeRoute, string> = {
  universal: 'Claude 버튼을 누르면 Claude 앱이 열리고 질문이 입력창에 채워져요. 확인하고 보내기만 누르면 돼요.',
  scheme: "Claude 앱 전용 링크(claude://)로 열어요. 누를 때마다 '열기' 확인 창이 뜰 수 있어요.",
  copy: "질문을 복사해 두고 Claude를 열어요. 입력창을 길게 눌러 '붙여넣기' 해 주세요.",
};

export function lengthLabel(maxUrlLen: number): string {
  if (maxUrlLen >= 12000) return '긴 질문도 끝까지 채워져요';
  if (maxUrlLen >= MAX_URL_LEN_DEFAULT) return '보통 길이 질문까지 채워져요';
  return '짧은 질문만 채워져요 (긴 질문은 붙여넣기)';
}

export function ClaudeStatus({ showLink = true, title = 'Claude 연결' }: { showLink?: boolean; title?: string }) {
  const claude = useStore((s) => s.settings.claude);
  const tested = claude.testedAt !== undefined;
  const age = tested ? diffDays(dayKey(claude.testedAt), dayKey()) : 0;
  const stale = tested && age >= RETEST_DAYS;
  const failing = (claude.fails ?? 0) >= 2;

  return (
    <section className="card ai-status" aria-label={title}>
      <div className="spread">
        <div className="row">
          <span className="ai-icon" aria-hidden="true">
            <Icon name="globe" />
          </span>
          <div className="h3">{title}</div>
        </div>
        {tested ? <span className="pill ok">테스트함</span> : <span className="pill">테스트 전</span>}
      </div>
      {tested ? (
        <dl className="ai-kv">
          <div>
            <dt>여는 방법</dt>
            <dd>{ROUTE_LABEL[claude.route]}</dd>
          </div>
          {claude.route !== 'copy' && (
            <div>
              <dt>질문 길이</dt>
              <dd>{lengthLabel(claude.maxUrlLen)}</dd>
            </div>
          )}
          <div>
            <dt>마지막 테스트</dt>
            <dd>
              {whenLabel(claude.testedAt ?? 0)}
              {claude.ios ? ` · iOS ${claude.ios}` : ''}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="small muted">이 iPhone에서 Claude 앱이 질문을 잘 받는지 2~3분 안에 확인해요. 한 번만 해 두면 Claude 버튼이 가장 잘 맞는 방법으로 열려요.</p>
      )}
      {failing && (
        <p className="small ai-note">
          <Icon name="info" /> 최근 Claude가 몇 번 열리지 않았어요. 연결 테스트를 다시 해 보면 좋아요.
        </p>
      )}
      {!failing && stale && (
        <p className="small ai-note">
          <Icon name="info" /> 테스트한 지 {age}일이 지났어요. Claude 앱이 업데이트됐다면 다시 확인해 보세요.
        </p>
      )}
      {showLink && (
        <a className="btn ghost block" href="#/claude-test">
          <Icon name="refresh" /> {tested ? '연결 테스트 다시 하기' : '연결 테스트 하기'}
        </a>
      )}
    </section>
  );
}
