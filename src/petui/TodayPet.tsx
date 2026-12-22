// 오늘 화면의 치즈냥이 카드: the cat (or its egg) with today's mood face, name, "아기 · Lv 3", a speech bubble
// (tap the cat: a little hop and the next line) and the growth bar. Celebrations missed elsewhere (an old
// save, a backup, a Claude check-in, a result screen left early) replay here once — hatch / evolution,
// then the naming sheet when there is no pet record yet — and are marked as seen.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { useConfirm } from '../components/common';
import { toast } from '../components/ui';
import { dayKey } from '../lib/dates';
import { TIERS } from '../lib/gamify';
import {
  DEFAULT_PET_NAME,
  eggCrackFor,
  growthMessage,
  moodExpression,
  moodFor,
  pendingGrowth,
  petLabel,
  petLine,
  STAGES,
  type GrowthStep,
  type PetStage,
} from '../pet/pet';
import { lineFor, petProgress, seenStage, stageMeta } from './model';
import { NAME_SHEET_DELAY_MS, useGrowthShow, useLater, usePageVisible, useSkin, type GrowthPlan } from './hooks';
import { GrowthBar, PetCardView, PetFigure, PetStage as Stage } from './PetPanel';
import { NameSheet } from './NameField';

interface Replay extends GrowthPlan {
  /** a pet record existed when the replay started (otherwise: ask for a name at the end) */
  named: boolean;
}

const stepsKey = (steps: readonly GrowthStep[]) => steps.map((s) => (s.kind === 'level' ? `l${s.level}` : `${s.kind[0]}${s.stage}`)).join(',');

export function TodayPet({ now }: { now: number }) {
  const pet = useStore((s) => s.pet);
  const totalXp = useStore((s) => s.stats.totalXp);
  const streak = useStore((s) => s.stats.streak);
  const day = useStore((s) => s.stats.days[dayKey(now)]);
  const goalTier = useStore((s) => s.settings.goalTier);
  const confirmOpen = useConfirm((s) => !!s.opts);
  const skin = useSkin(now);
  const xmas = skin === 'christmas';
  const visible = usePageVisible();
  const goal = TIERS[goalTier].xp;
  const prog = useMemo(() => petProgress(totalXp, goal), [totalXp, goal]);
  const mood = moodFor(day, goal);
  const name = pet?.name ?? DEFAULT_PET_NAME;

  // ---- missed celebrations: replay, mark seen, then (no record yet) ask for a name
  const pending = useMemo(() => pendingGrowth(pet, totalXp), [pet, totalXp]);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [note, setNote] = useState<string | null>(null); // the last growth line, until the next tap
  const [askName, setAskName] = useState(false);
  const onStep = useCallback((step: GrowthStep, stage: PetStage) => {
    if (step.kind !== 'level') useStore.getState().markPetSeen(stage);
  }, []);
  const later = useLater(NAME_SHEET_DELAY_MS);
  const onFinish = useCallback(() => {
    if (!replay) return;
    const last = replay.steps[replay.steps.length - 1];
    if (last) setNote(growthMessage(last, replay.name));
    if (!replay.named && replay.steps.some((s) => s.kind === 'hatch')) later(() => setAskName(true));
  }, [replay, later]);
  const show = useGrowthShow(replay, { onStep, onFinish });
  const replaying = !!replay && !show.finished;
  useEffect(() => {
    if (replaying || !visible || pending.steps.length === 0) return;
    // the same steps again right after playing them would mean they could not be saved: never loop
    if (replay && stepsKey(replay.steps) === stepsKey(pending.steps)) return;
    setReplay({ steps: pending.steps, start: seenStage(pet), name, named: !!pet });
  }, [replaying, replay, visible, pending, pet, name]);

  // ---- tapping the cat: a hop, a happy face and the next line
  const [taps, setTaps] = useState(0);
  const [hopping, setHopping] = useState(false);
  const pat = () => {
    if (replaying) return;
    setNote(null);
    setTaps((n) => n + 1);
    setHopping(true);
  };

  const waiting = !replaying && pending.steps.length > 0; // a replay is about to start: keep the old look
  const stage: PetStage = replaying ? show.stage : waiting ? seenStage(pet) : prog.stage;
  const labelStage: PetStage = replaying ? show.labelStage : stage;
  const egg = labelStage === 0;
  const crack = stage === 0 ? (waiting ? 0 : eggCrackFor(totalXp)) : 0;
  const line = replaying ? show.message : (note ?? petLine({ mood, stage, name, skin, now, streak, eggCrack: crack }, taps));
  // a tap, or the growth line still showing after a celebration: happy, never sleepy
  const cheering = hopping || note !== null;
  const expression = replaying ? show.expression : cheering ? 'happy' : moodExpression(mood);

  return (
    <>
      <PetCardView
        xmas={xmas}
        label={egg ? '치즈냥이 알' : `${name} 치즈냥이`}
        name={name}
        meta={egg ? '알 · 곧 만나요' : replaying ? STAGES[labelStage].name : stageMeta({ stage: labelStage, stageName: STAGES[labelStage].name, level: prog.level })}
        line={line}
        stage={
          <Stage xmas={xmas} onPet={pat} label={egg ? '알 톡톡 두드리기' : `${name} 쓰다듬기`}>
            <PetFigure
              stage={stage}
              expression={expression}
              eggCrack={crack}
              skin={skin}
              size={96}
              title={petLabel(name, labelStage, replaying || cheering ? 'happy' : mood)}
              sleepy={!replaying && !cheering && mood === 'sleepy'}
              motion={replaying ? show.motion : hopping ? 'cheer' : 'idle'}
              motionKey={replaying ? show.motionKey : `tap-${taps}`}
              fromStage={replaying ? show.fromStage : undefined}
              onMotionEnd={replaying ? show.onMotionEnd : () => setHopping(false)}
            />
          </Stage>
        }
        // the bar of the stage on screen: full ("ready to grow") until a missed hatch / evolution has replayed,
        // then the new stage's bar fills from 0
        grow={<GrowthBar key={labelStage} line={lineFor(labelStage, prog)} from={replay && labelStage >= prog.stage ? 0 : undefined} />}
      />
      <NameSheet
        open={askName && !confirmOpen}
        initial={name}
        stage={prog.stage}
        skin={skin}
        sub={`${prog.stage <= 1 ? '새로 태어난 아기 치즈냥이예요.' : '함께 자라 온 치즈냥이예요.'} 이름은 나 화면에서 언제든 바꿀 수 있어요.`}
        onSave={(n) => {
          useStore.getState().namePet(n);
          setAskName(false);
          toast(`반가워요, ${n}!`);
        }}
        onClose={() => setAskName(false)}
      />
    </>
  );
}
