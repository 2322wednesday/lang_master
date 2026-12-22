// 나 화면의 치즈냥이 프로필: the cat big, its name (rename), stage and level, "함께한 지 n일", the growth
// line 알 → 아기 → 어린이 → 청소년 (stages not reached yet as silhouettes) and XP to the next stage.
import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { toast } from '../components/ui';
import { Icon } from '../components/Icon';
import { TIERS } from '../lib/gamify';
import { DEFAULT_PET_NAME, eggCrackFor, petLabel, STAGES } from '../pet/pet';
import { PixelPet } from '../pet/PixelPet';
import { daysTogether, lineFor, petProgress, shownStage, stageMeta, stageRequirement } from './model';
import { useSkin } from './hooks';
import { GrowthBar, PetFigure, PetStage as Stage } from './PetPanel';
import { NameSheet } from './NameField';
import { PetSilhouette } from './PetSilhouette';

export function MePetCard({ today }: { today: string }) {
  const pet = useStore((s) => s.pet);
  const totalXp = useStore((s) => s.stats.totalXp);
  const days = useStore((s) => s.stats.days);
  const goalTier = useStore((s) => s.settings.goalTier);
  const skin = useSkin();
  const xmas = skin === 'christmas';
  const prog = useMemo(() => petProgress(totalXp, TIERS[goalTier].xp), [totalXp, goalTier]);
  const together = useMemo(() => daysTogether(pet, { days }, today), [pet, days, today]);
  const name = pet?.name ?? DEFAULT_PET_NAME;
  // a hatch / evolution not celebrated yet keeps the earlier look here too (it replays on 오늘)
  const stage = shownStage(pet, totalXp);
  const [taps, setTaps] = useState(0);
  const [hopping, setHopping] = useState(false);
  const [renaming, setRenaming] = useState(false);

  return (
    <>
      <section className={`card mp-card ${xmas ? 'xm-snowcap' : ''}`} aria-labelledby="mp-name">
        <div className="mp-top">
          <Stage
            xmas={xmas}
            className="mp-stage"
            label={stage === 0 ? '알 톡톡 두드리기' : `${name} 쓰다듬기`}
            onPet={() => {
              setTaps((n) => n + 1);
              setHopping(true);
            }}
          >
            <PetFigure
              stage={stage}
              eggCrack={eggCrackFor(totalXp)}
              expression={hopping ? 'happy' : 'normal'}
              skin={skin}
              size={128}
              title={petLabel(name, stage)}
              motion={hopping ? 'cheer' : 'idle'}
              motionKey={taps}
              onMotionEnd={() => setHopping(false)}
            />
          </Stage>
          <div className="mp-info">
            <div className="mp-name-row">
              <h2 className="mp-name" id="mp-name">
                {name}
              </h2>
              <button type="button" className="icon-btn mp-rename" aria-label="이름 바꾸기" onClick={() => setRenaming(true)}>
                <Icon name="edit" size={20} />
              </button>
            </div>
            <p className="mp-meta">{stage === 0 ? '알 · 곧 만나요' : stageMeta({ stage, stageName: STAGES[stage].name, level: prog.level })}</p>
            <p className="mp-desc">{STAGES[stage].desc}</p>
            <p className="mp-days">
              <Icon name="calendar" size={16} />
              함께한 지 {together.toLocaleString('ko-KR')}일
            </p>
          </div>
        </div>

        <ol className="mp-line" aria-label="성장 단계">
          {STAGES.map((st) => {
            const reached = st.stage <= stage;
            const current = st.stage === stage;
            return (
              <li key={st.stage} className={`mp-step ${reached ? 'on' : 'off'} ${current ? 'now' : ''}`} aria-current={current ? 'step' : undefined}>
                <span className="mp-step-pic">
                  {reached ? (
                    <PixelPet stage={st.stage} eggCrack={0} skin={skin} size={48} motion="none" expression="normal" title={`${st.name} 치즈냥이`} />
                  ) : (
                    <PetSilhouette stage={st.stage} size={48} />
                  )}
                </span>
                <span className="mp-step-name">{st.name}</span>
                <span className="mp-step-req">{current ? '지금' : reached ? '지났어요' : stageRequirement(st.stage)}</span>
              </li>
            );
          })}
        </ol>

        <GrowthBar line={lineFor(stage, prog)} />
      </section>

      <NameSheet
        open={renaming}
        initial={name}
        stage={stage}
        skin={skin}
        title="이름 바꾸기"
        sub="1~8자로 지어 주세요. 이모지도 괜찮아요."
        saveLabel="바꾸기"
        onSave={(n) => {
          useStore.getState().namePet(n);
          setRenaming(false);
          toast('이름을 바꿨어요');
        }}
        onClose={() => setRenaming(false)}
      />
    </>
  );
}
