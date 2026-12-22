// A stage not reached yet, drawn as a flat silhouette of its sprite (fill = currentColor, so CSS picks a
// tone that works in light and dark). Same 32×32 grid as PixelPet; static (no motion, no blinking).
import { memo, useMemo } from 'react';
import { composeKeys, mergeRuns, runsToPaths, SPRITE_SIZE, type SpriteStage } from '../pet/sprites';

const cache = new Map<SpriteStage, string>();

function silhouettePath(stage: SpriteStage): string {
  const hit = cache.get(stage);
  if (hit !== undefined) return hit;
  const grid = composeKeys({ stage, expression: 'normal' }).map((row) => row.map((k) => (k === '.' ? null : '#000')));
  const d = runsToPaths(mergeRuns(grid)).map((p) => p.d).join('');
  cache.set(stage, d);
  return d;
}

export const PetSilhouette = memo(function PetSilhouette({ stage, size = 48, className }: { stage: SpriteStage; size?: number; className?: string }) {
  const d = useMemo(() => silhouettePath(stage), [stage]);
  return (
    <svg
      className={`pt-silhouette ${className ?? ''}`}
      width={size}
      height={size}
      viewBox={`0 0 ${SPRITE_SIZE} ${SPRITE_SIZE}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} fill="currentColor" />
    </svg>
  );
});
