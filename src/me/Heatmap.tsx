// 12-week study calendar (docs/SPEC.md §3.15): 7 rows Mon–Sun, one column per week, intensity by day
// XP against the daily goal, small EN/JA dots for each language studied, a shield on protected days.
import type { HeatWeek } from './stats';
import { formatKoDate } from '../lib/dates';
import { Icon } from '../components/Icon';

const WEEKDAY_LABELS = ['월', '', '수', '', '금', '', '일'];

function cellLabel(c: HeatWeek['cells'][number]): string {
  if (c.future) return formatKoDate(c.key);
  const parts = [formatKoDate(c.key)];
  if (c.xp > 0) parts.push(`${c.xp} XP`);
  if (c.en) parts.push('영어');
  if (c.ja) parts.push('일본어');
  if (c.frozen && !c.qualified) parts.push('보호권으로 이어짐');
  if (!c.xp && !(c.frozen && !c.qualified)) parts.push('기록 없음');
  return parts.join(' · ');
}

export function CalendarHeatmap({ weeks }: { weeks: HeatWeek[] }) {
  const cells = weeks.flatMap((w) => w.cells).filter((c) => !c.future);
  const studied = cells.filter((c) => c.qualified).length;
  const both = cells.filter((c) => c.en && c.ja).length;
  const summary = `최근 ${weeks.length}주 학습 달력: 공부한 날 ${studied}일, 두 언어 함께 ${both}일`;
  return (
    <figure className="me-hm">
      <div className="me-hm-grid" style={{ gridTemplateColumns: `auto repeat(${weeks.length}, minmax(0, 1fr))` }} role="img" aria-label={summary}>
        <span className="me-hm-month" aria-hidden="true" />
        {WEEKDAY_LABELS.map((d, i) => (
          <span key={`wd-${i}`} className="me-hm-wd" aria-hidden="true">
            {d}
          </span>
        ))}
        {weeks.map((w) => [
          <span key={`m-${w.monday}`} className="me-hm-month" aria-hidden="true">
            {w.month ?? ''}
          </span>,
          ...w.cells.map((c) => (
            <span
              key={c.key}
              title={cellLabel(c)}
              aria-hidden="true"
              className={`me-hm-cell l${c.level}${c.today ? ' today' : ''}${c.future ? ' future' : ''}${c.frozen && !c.qualified ? ' frozen' : ''}`}
            >
              {c.frozen && !c.qualified && !c.future && <Icon name="shield" />}
              {(c.en || c.ja) && (
                <span className="me-hm-dots">
                  {c.en && <i className="en" />}
                  {c.ja && <i className="ja" />}
                </span>
              )}
            </span>
          )),
        ])}
      </div>
      <figcaption className="me-hm-legend">
        <span className="me-hm-scale" aria-hidden="true">
          적게
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className={`me-hm-cell l${l}`} />
          ))}
          목표
        </span>
        <span className="me-hm-keys">
          <span>
            <i className="me-hm-dot en" aria-hidden="true" /> 영어
          </span>
          <span>
            <i className="me-hm-dot ja" aria-hidden="true" /> 일본어
          </span>
          <span>
            <Icon name="shield" size={14} /> 보호권
          </span>
        </span>
      </figcaption>
    </figure>
  );
}
