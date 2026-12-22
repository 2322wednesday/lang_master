// 업적 (docs/SPEC.md §3.15): every achievement — unlocked in color with the date, locked in grey
// with how to earn it (and honest progress numbers where the rule is a simple count).
import { useMemo } from 'react';
import { useStore } from '../state/store';
import type { Route } from '../lib/router';
import { dayKey } from '../lib/dates';
import { ACHIEVEMENTS } from '../lib/achievements';
import { manifest } from '../lib/content';
import { ProgressBar, TopBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { achievementProgress, achievementViews, howToEarn, type AchievementView } from '../me/achievementInfo';
import { formatKoFullDate, formatNumber } from '../me/stats';

function UnlockedTile({ v }: { v: AchievementView }) {
  return (
    <li className="me-ach-tile on">
      <span className="me-ach-icon on">
        <Icon name={v.def.icon} size={26} />
      </span>
      <span className="me-ach-title">{v.def.title}</span>
      <span className="me-ach-desc">{v.def.desc}</span>
      {v.at != null && (
        <span className="me-ach-date">
          <Icon name="check" size={14} /> {formatKoFullDate(dayKey(v.at))}
        </span>
      )}
    </li>
  );
}

function LockedTile({ v, progress }: { v: AchievementView; progress: { value: number; max: number } | null }) {
  return (
    <li className="me-ach-tile">
      <span className="me-ach-icon">
        <Icon name={v.def.icon} size={26} />
        <span className="me-ach-lock" aria-hidden="true">
          <Icon name="lock" size={12} />
        </span>
      </span>
      <span className="me-ach-title">
        {v.def.title}
        <span className="me-sr"> (아직 받지 않았어요)</span>
      </span>
      <span className="me-ach-desc">{howToEarn(v.def)}</span>
      {progress && progress.value > 0 && (
        <span className="me-ach-progress">
          <ProgressBar value={progress.value} max={progress.max} thin label={`${v.def.title} 진행도`} />
          <span className="me-ach-count">
            {formatNumber(progress.value)}/{formatNumber(progress.max)}
          </span>
        </span>
      )}
    </li>
  );
}

export default function Achievements({ route: _route }: { route: Route }) {
  const achievements = useStore((s) => s.stats.achievements);
  const cards = useStore((s) => s.cards);
  const stats = useStore((s) => s.stats);
  const progress = useStore((s) => s.progress);
  const { unlocked, locked } = useMemo(() => achievementViews(achievements), [achievements]);
  const progressById = useMemo(
    () => new Map(locked.map((v) => [v.def.id, achievementProgress(v.def.id, { cards, stats, progress }, manifest)])),
    [locked, cards, stats, progress],
  );
  const total = ACHIEVEMENTS.length;

  return (
    <>
      <TopBar title="업적" back="/me" />
      <div className="me-page">
        <section className="card me-ach-summary">
          <span className="me-ach-summary-icon">
            <Icon name="trophy" size={28} />
          </span>
          <span className="stack grow" style={{ gap: 6 }}>
            <span className="h3">
              {unlocked.length}/{total}개 달성
            </span>
            <ProgressBar value={unlocked.length} max={total} tone="xp" thin label="업적 달성" />
            <span className="tiny muted">한 번 받은 업적은 사라지지 않아요.</span>
          </span>
        </section>

        {unlocked.length > 0 && (
          <section aria-labelledby="ach-on">
            <h2 className="section-title" id="ach-on">
              받은 업적
            </h2>
            <ul className="me-ach-grid">
              {unlocked.map((v) => (
                <UnlockedTile key={v.def.id} v={v} />
              ))}
            </ul>
          </section>
        )}

        {locked.length > 0 && (
          <section aria-labelledby="ach-off">
            <h2 className="section-title" id="ach-off">
              {unlocked.length ? '앞으로 받을 업적' : '이렇게 하면 받아요'}
            </h2>
            <ul className="me-ach-grid">
              {locked.map((v) => (
                <LockedTile key={v.def.id} v={v} progress={progressById.get(v.def.id) ?? null} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
