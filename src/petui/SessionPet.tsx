// The small 치즈냥이 in the session top bar (next to the progress bar): it hops with a happy face after a
// right answer and shakes with a sad one after a wrong answer, then goes back to its resting face; a
// "+N XP" float rises on right answers. In the first lesson the egg sits there and cracks as XP comes in.
// Between reactions it sits still (no breathing, blinking or egg rocking): lesson screens stay calm while
// the learner answers, and only the short reaction to an answer moves.
// Checkpoints (exam mode) get no reactions and no XP floats: they would give the answers away.
// Decorative for screen readers (the feedback sheet announces the result).
import { useEffect, useState } from 'react';
import { answerReaction, type EggCrack, type PetExpression, type PetStage } from '../pet/pet';
import { PixelPet } from '../pet/PixelPet';
import type { Skin } from '../lib/season';

/** One graded answer to react to; `n` grows with every answer so back-to-back answers replay the motion. */
export interface PetReaction {
  n: number;
  correct: boolean;
  /** XP this answer earned (0: no float) */
  xp: number;
}

/** The reaction face stays this long (also under reduced motion, where nothing moves). */
export const REACTION_MS = 900;

export function SessionPet({
  stage,
  eggCrack = 0,
  skin,
  rest,
  reaction,
  size = 48,
}: {
  stage: PetStage;
  eggCrack?: EggCrack;
  skin: Skin;
  /** resting face between reactions */
  rest: PetExpression;
  reaction: PetReaction | null;
  size?: number;
}) {
  // the reaction face of answer n lasts REACTION_MS (independent of the motion, so it reads the same without motion)
  const [ended, setEnded] = useState<number | null>(null);
  useEffect(() => {
    if (!reaction) return;
    const n = reaction.n;
    const t = window.setTimeout(() => setEnded(n), REACTION_MS);
    return () => window.clearTimeout(t);
  }, [reaction]);

  const react = reaction ? answerReaction(reaction.correct) : null;
  const reacting = !!reaction && ended !== reaction.n;
  return (
    <span className={`sp ${stage === 0 ? 'egg' : ''}`} aria-hidden="true" style={{ width: size, height: size }}>
      <PixelPet
        stage={stage}
        eggCrack={eggCrack}
        skin={skin}
        size={size}
        expression={reacting && react ? react.expression : rest}
        // REACTION_MS outlasts the cheer / shake motions (PET_MOTION_MS), so a reaction is never cut short
        motion={reacting && react ? react.motion : 'none'}
        motionKey={reaction?.n ?? 0}
      />
      {reaction && reaction.correct && reaction.xp > 0 && (
        <span key={reaction.n} className="sp-xp">
          +{reaction.xp} XP
        </span>
      )}
    </span>
  );
}
