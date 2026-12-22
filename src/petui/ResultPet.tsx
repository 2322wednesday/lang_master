// The 치즈냥이 on the result screen: it plays what this session grew — the egg hatching (then the naming
// sheet, prefilled with the name given in onboarding or 치즈), an evolution, level-ups — marks each hatch /
// evolution as seen, and otherwise just sits there happy with its growth bar filling by the XP just earned.
import { useCallback, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { TIERS } from '../lib/gamify';
import { DEFAULT_PET_NAME, eggCrackFor, josa, nextEvolution, petLabel, STAGES, stageFor, type GrowthStep, type PetStage } from '../pet/pet';
import { lineFor, petProgress, resultGrowth, stageMeta } from './model';
import { NAME_SHEET_DELAY_MS, useGrowthShow, useLater, useSkin, type GrowthPlan } from './hooks';
import { GrowthBar, PetCardView, PetFigure, PetStage as Stage } from './PetPanel';
import { NameSheet } from './NameField';

/** A calm line for a result without growth news. */
function restLine(name: string, gained: number): string {
  const ga = `${name}${josa(name, '이/가')}`;
  return gained > 0 ? `${ga} ${gained.toLocaleString('ko-KR')} XP만큼 자랐어요.` : `${ga} 옆에서 응원하고 있어요.`;
}

/** Level to show once `done` steps have played (level-ups and evolutions raise it; nothing lowers it). */
function levelAfter(steps: readonly GrowthStep[], done: number, start: number): number {
  let level = start;
  for (const s of steps.slice(0, done)) {
    if (s.kind === 'level') level = Math.max(level, s.level);
    else if (s.kind === 'evolve') level = Math.max(level, STAGES[s.stage].minLevel);
  }
  return level;
}

export function ResultPet({ before, after }: { before: number; after: number }) {
  // the record as it was when the result opened (markPetSeen below updates the store, not this plan)
  const [pet] = useState(() => useStore.getState().pet);
  const goalTier = useStore((s) => s.settings.goalTier);
  const currentName = useStore((s) => s.pet?.name);
  const skin = useSkin();
  const xmas = skin === 'christmas';
  const name = currentName ?? pet?.name ?? DEFAULT_PET_NAME;
  const goal = TIERS[goalTier].xp;
  const prog = useMemo(() => petProgress(after, goal), [after, goal]);
  const levelBefore = useMemo(() => petProgress(before, goal).level, [before, goal]);

  const [plan] = useState<GrowthPlan & { hatches: boolean }>(() => {
    const growth = resultGrowth(pet, before, after);
    return { steps: growth.steps, start: growth.start, name: pet?.name ?? DEFAULT_PET_NAME, hatches: growth.hatches };
  });
  const [askName, setAskName] = useState(false);
  const [named, setNamed] = useState(false);
  const onStep = useCallback((step: GrowthStep, stage: PetStage) => {
    if (step.kind !== 'level') useStore.getState().markPetSeen(stage);
  }, []);
  // the cat was just born: name it here (prefilled; closing the sheet keeps the name) once its line was seen
  const later = useLater(NAME_SHEET_DELAY_MS);
  const onFinish = useCallback(() => {
    if (plan.hatches) later(() => setAskName(true));
  }, [plan, later]);
  const show = useGrowthShow(plan.steps.length ? plan : null, { onStep, onFinish });

  const celebrating = plan.steps.length > 0;
  const stage: PetStage = celebrating ? show.stage : prog.stage;
  const labelStage: PetStage = celebrating ? show.labelStage : prog.stage;
  const level = celebrating && !show.finished ? levelAfter(plan.steps, show.done, levelBefore) : prog.level;
  // The bar belongs to the stage on screen: while a hatch / evolution has not played yet it is that stage's
  // bar, filling up to full ("ready to grow"); then a fresh bar for the new stage fills from 0. Without a new
  // stage it fills from where it stood before this session.
  const behind = labelStage < prog.stage;
  const from = useMemo(() => {
    const was = stageFor(before);
    if (behind) return was === labelStage ? (nextEvolution(before)?.progress ?? 0) : was < labelStage ? 0 : 1;
    if (plan.start < prog.stage || was !== prog.stage) return 0;
    const n = nextEvolution(before);
    return n ? n.progress : petProgress(before, goal).line.progress;
  }, [behind, labelStage, before, goal, plan.start, prog.stage]);
  const gained = Math.max(0, after - before);
  const line = named ? '좋은 이름이에요! 잘\u00a0부탁해요.' : celebrating ? show.message : stage === 0 ? '조금만 더 하면 알이 깨어나요.' : restLine(name, gained);

  return (
    <>
      <PetCardView
        xmas={xmas}
        className="rp-card"
        label={labelStage === 0 ? '치즈냥이 알' : `${name} 치즈냥이`}
        name={name}
        meta={stageMeta({ stage: labelStage, stageName: STAGES[labelStage].name, level })}
        line={line}
        stage={
          <Stage xmas={xmas}>
            <PetFigure
              stage={stage}
              expression="happy"
              eggCrack={stage === 0 ? eggCrackFor(after) : 0}
              skin={skin}
              size={96}
              title={petLabel(name, labelStage, 'happy')}
              motion={show.playing ? show.motion : 'idle'}
              motionKey={show.motionKey}
              fromStage={show.fromStage}
              onMotionEnd={show.onMotionEnd}
            />
          </Stage>
        }
        grow={<GrowthBar key={labelStage} line={lineFor(labelStage, prog)} from={from} />}
      />
      <NameSheet
        open={askName}
        initial={name}
        stage={prog.stage}
        skin={skin}
        sub="방금 태어난 아기 치즈냥이예요. 이름은 나 화면에서 언제든 바꿀 수 있어요."
        onSave={(n) => {
          useStore.getState().namePet(n);
          setAskName(false);
          setNamed(true); // the cat says thanks in its bubble (a toast would cover the result buttons)
        }}
        onClose={() => setAskName(false)}
      />
    </>
  );
}
