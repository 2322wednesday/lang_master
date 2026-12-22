// Daily XP goal ring (SVG). The number in the middle is today's XP; the ring fills toward the goal.
export function GoalRing({ value, goal, size = 92, stroke = 10 }: { value: number; goal: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = goal > 0 ? Math.max(0, Math.min(1, value / goal)) : 0;
  const met = goal > 0 && value >= goal;
  const c = size / 2;
  return (
    <div className={`td-ring ${met ? 'met' : ''}`} style={{ width: size, height: size }} role="img" aria-label={`오늘 ${value}/${goal} XP${met ? ', 목표 달성' : ''}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="track" cx={c} cy={c} r={r} fill="none" strokeWidth={stroke} />
        {pct > 0 && (
          <circle
            className="bar"
            cx={c}
            cy={c}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - pct)}
            transform={`rotate(-90 ${c} ${c})`}
          />
        )}
      </svg>
      <div className="td-ring-center" aria-hidden="true">
        <span className="td-ring-num">{value}</span>
        <span className="td-ring-of">/ {goal} XP</span>
      </div>
    </div>
  );
}
