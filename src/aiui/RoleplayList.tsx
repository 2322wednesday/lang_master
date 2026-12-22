// Role-play shortcuts for the AI hub (SPEC §3.13 item 2): units the learner has opened or started that
// come with a role-play, most recent first. Unit files are lazy chunks, so they are loaded a page at a time.
import { useEffect, useMemo, useState } from 'react';
import type { UnitContent } from '../types/content';
import { useStore } from '../state/store';
import { loadUnit, manifest } from '../lib/content';
import { link } from '../lib/router';
import { LangPill } from '../components/ui';
import { Icon } from '../components/Icon';
import { LoadError, Loading } from './LoadState';
import { recentUnitIds } from './helpers';

const PAGE = 8;

export function RoleplayList() {
  const progress = useStore((s) => s.progress);
  const langOrder = useStore((s) => s.settings.langOrder);
  const candidates = useMemo(
    // recentUnitIds reads only the progress and the language order of the snapshot
    () => recentUnitIds(manifest, useStore.getState().snapshot()),
    [progress, langOrder],
  );
  const [limit, setLimit] = useState(PAGE);
  const [nonce, setNonce] = useState(0);
  /** unit id → content, or null when the file failed to load */
  const [loaded, setLoaded] = useState<ReadonlyMap<string, UnitContent | null>>(new Map());

  const ids = candidates.slice(0, limit);
  const idsKey = ids.join(',');

  useEffect(() => {
    const missing = ids.filter((id) => !loaded.has(id));
    if (!missing.length) return;
    let alive = true;
    void Promise.allSettled(missing.map((id) => loadUnit(id))).then((results) => {
      if (!alive) return;
      setLoaded((prev) => {
        const next = new Map(prev);
        results.forEach((r, i) => next.set(missing[i], r.status === 'fulfilled' ? r.value : null));
        return next;
      });
    });
    return () => {
      alive = false;
    };
    // `loaded` is read as of this render on purpose: re-running after each load would find nothing missing
  }, [idsKey, nonce]);

  const pending = ids.some((id) => !loaded.has(id));
  const units = ids.map((id) => loaded.get(id)).filter((u): u is UnitContent => !!u?.roleplay);
  const failed = ids.filter((id) => loaded.get(id) === null);

  const retry = () => {
    setLoaded((prev) => new Map([...prev].filter(([, u]) => u !== null)));
    setNonce((n) => n + 1);
  };

  if (!candidates.length) {
    return (
      <p className="card flat small muted ai-hint">
        <Icon name="info" /> 레슨을 시작한 단원의 롤플레이가 여기에 나와요. 먼저{' '}
        <a className="ai-link" href="#/learn/ja">
          일본어
        </a>
        나{' '}
        <a className="ai-link" href="#/learn/en">
          영어
        </a>{' '}
        단원을 열어 보세요.
      </p>
    );
  }
  if (!units.length && pending) return <Loading />;
  if (!units.length && failed.length === ids.length) return <LoadError title="롤플레이를 불러오지 못했어요" onRetry={retry} />;

  return (
    <div className="stack">
      {units.length > 0 ? (
        <div className="list">
          {units.map((u) => (
            <a key={u.id} className="li" href={link('/roleplay', u.id)}>
              <span className="ai-icon" aria-hidden="true">
                <Icon name="chat" />
              </span>
              <span className="grow">
                <span className="h3 ai-block">{u.roleplay?.title}</span>
                <span className="tiny muted ai-block">{u.title}</span>
              </span>
              <LangPill lang={u.lang} />
              <span className="chev" aria-hidden="true">
                <Icon name="chev" size={20} />
              </span>
            </a>
          ))}
        </div>
      ) : (
        <p className="card flat small muted ai-hint">
          <Icon name="info" /> 최근 단원에는 롤플레이가 아직 없어요.
        </p>
      )}
      {failed.length > 0 && units.length > 0 && (
        <button type="button" className="btn text" onClick={retry}>
          <Icon name="refresh" /> 일부 단원을 불러오지 못했어요 · 다시 시도
        </button>
      )}
      {pending && units.length > 0 && <Loading />}
      {!pending && candidates.length > limit && (
        <button type="button" className="btn text" onClick={() => setLimit((n) => n + PAGE)}>
          <Icon name="down" /> 이전 단원 더 보기
        </button>
      )}
    </div>
  );
}
