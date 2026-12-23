// 시작하기 (docs/SPEC.md §3.1, fullscreen): 환영 → 설치 확인 → 하루 목표 → 학습 순서 → 소리 확인 → 치즈냥이 알 → 마무리.
// The choices are kept locally and saved on "시작하기" (setSettings({onboarded, goalTier, langOrder})),
// the cat's name when leaving its step (namePet), then the learner goes straight to the first hiragana
// lesson — where the egg hatches at the end — (or 오늘 when kana was already started).
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Lang } from '../types/content';
import type { GoalTier } from '../types/state';
import { useStore, persistNow } from '../state/store';
import { navigate, type Route } from '../lib/router';
import { manifest } from '../lib/content';
import { kanaLessons } from '../engine/plan';
import { TIERS } from '../lib/gamify';
import { findClip, lastSource, ready } from '../lib/clips';
import { SOUND_SAMPLES } from '../lib/spoken';
import { speak, stopSpeaking, voicesFor } from '../lib/tts';
import { sfx } from '../lib/sfx';
import { requestPersistence } from '../lib/storage';
import { unlockAllAudio } from '../components/common';
import { TargetText } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { LangOrderPicker, TierPicker } from '../me/controls';
import { isIos, isStandalone } from '../me/platform';
import { DEFAULT_PET_NAME, validatePetName } from '../pet/pet';
import { PixelPet } from '../pet/PixelPet';
import { PetNameField } from '../petui/NameField';
import { useSkin } from '../petui/hooks';

type StepId = 'welcome' | 'install' | 'goal' | 'order' | 'sound' | 'pet' | 'finish';
const STEPS: StepId[] = ['welcome', 'install', 'goal', 'order', 'sound', 'pet', 'finish'];

const LANG_NAME: Record<Lang, string> = { en: '영어', ja: '일본어' };

type SoundState = 'idle' | 'playing' | 'done' | 'novoice';

const appIcon = `${import.meta.env.BASE_URL}icons/apple-touch-icon.png`;

function Point({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <li className="ob-point">
      <span className="ob-point-icon">
        <Icon name={icon} size={22} />
      </span>
      <span className="stack" style={{ gap: 2 }}>
        <span className="h3">{title}</span>
        <span className="small muted">{children}</span>
      </span>
    </li>
  );
}

function StepHead({ title, sub, headRef }: { title: string; sub?: ReactNode; headRef: RefObject<HTMLHeadingElement | null> }) {
  return (
    <div className="ob-head">
      <h1 className="ob-title" tabIndex={-1} ref={headRef}>
        {title}
      </h1>
      {sub && <p className="ob-sub">{sub}</p>}
    </div>
  );
}

function InstallGuide() {
  return (
    <>
      <div className="ob-illus" aria-hidden="true">
        <span className="ob-illus-step">
          <span className="ob-illus-icon">
            <Icon name="share" size={26} />
          </span>
          <span className="tiny">공유</span>
        </span>
        <Icon name="chev" size={18} />
        <span className="ob-illus-step">
          <span className="ob-illus-icon">
            <Icon name="plus" size={26} />
          </span>
          <span className="tiny">홈 화면에 추가</span>
        </span>
        <Icon name="chev" size={18} />
        <span className="ob-illus-step">
          <img className="ob-illus-app" src={appIcon} alt="" width={48} height={48} />
          <span className="tiny">Lang Master</span>
        </span>
      </div>
      <ol className="ob-steps">
        <li>
          Safari 아래쪽(또는 위쪽)의 <b>공유 버튼</b>
          <Icon name="share" size={16} />을 눌러요.
        </li>
        <li>
          메뉴를 내려 <b>홈 화면에 추가</b>를 골라요.
        </li>
        <li>
          <b>웹 앱으로 열기</b>가 켜진 채로 <b>추가</b>를 눌러요.
        </li>
        <li>
          홈 화면의 <b>Lang Master</b> 아이콘으로 열어요.
        </li>
      </ol>
    </>
  );
}

export default function Onboarding({ route: _route }: { route: Route }) {
  const saved = useStore((s) => s.settings);
  const [step, setStep] = useState(0);
  const [tier, setTier] = useState<GoalTier>(saved.goalTier);
  const [order, setOrder] = useState<[Lang, Lang]>(saved.langOrder);
  const [added, setAdded] = useState(false);
  const [sound, setSound] = useState<Record<Lang, SoundState>>({ en: 'idle', ja: 'idle' });
  const [env] = useState(() => ({ standalone: isStandalone(), ios: isIos() }));
  const [petName, setPetName] = useState(() => useStore.getState().pet?.name ?? DEFAULT_PET_NAME);
  const [petError, setPetError] = useState<string | null>(null);
  const [eggTaps, setEggTaps] = useState(0);
  const [eggHop, setEggHop] = useState(false); // one hop per tap, then the egg rocks idly again
  const skin = useSkin();
  const headRef = useRef<HTMLHeadingElement | null>(null);
  const first = useRef(true);
  const id = STEPS[step];

  // move focus to the new step's heading (screen readers) and back to the top
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    headRef.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    if (id === 'finish') void requestPersistence();
    if (id !== 'sound') stopSpeaking();
  }, [id]);

  useEffect(() => () => stopSpeaking(), []);

  const next = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));
  const prev = () => setStep((s) => Math.max(0, s - 1));

  const play = (lang: Lang) => {
    unlockAllAudio(); // inside the tap: unlocks Web Audio + speech on iOS
    const text = SOUND_SAMPLES[lang];
    const deviceVoices = voicesFor(lang).catch(() => []);
    setSound((s) => ({ ...s, [lang]: 'playing' }));
    // neither a recording nor a voice on this phone: nothing to hear
    void Promise.all([deviceVoices, ready()]).then(([own]) => {
      if (!own.length && !findClip(lang, text)) setSound((s) => ({ ...s, [lang]: 'novoice' }));
    });
    void speak(text, lang).finally(async () => {
      const silent = lastSource() === 'device' && !(await deviceVoices).length; // the recording could not be fetched
      setSound((s) => (s[lang] === 'playing' ? { ...s, [lang]: silent ? 'novoice' : 'done' } : s));
    });
  };

  const chime = () => {
    unlockAllAudio();
    sfx.correct();
  };

  /** The egg's step: keep the name (1-8 characters) and go on. */
  const namePet = () => {
    const check = validatePetName(petName);
    if (!check.ok) {
      setPetError(check.error);
      return;
    }
    useStore.getState().namePet(check.name);
    setPetName(check.name);
    next();
  };

  const finish = () => {
    unlockAllAudio(); // the first lesson can play audio right away
    stopSpeaking();
    useStore.getState().setSettings({ onboarded: true, goalTier: tier, langOrder: order });
    void persistNow();
    // a fresh start goes straight into the first hiragana lesson; otherwise (kana already begun,
    // e.g. after importing a backup, or no kana content) to 오늘
    const lessons = kanaLessons(manifest, useStore.getState().snapshot());
    const kanaStarted = lessons.some((k) => k.done);
    const firstKana = lessons.find((k) => k.script === 'hiragana' && k.unlocked) ?? lessons.find((k) => k.unlocked);
    navigate(firstKana && !kanaStarted ? `/kana/${encodeURIComponent(firstKana.id)}` : '/', { replace: true });
  };

  let body: ReactNode;
  let foot: ReactNode;
  const back = (
    <button type="button" className="btn ghost" onClick={prev}>
      이전
    </button>
  );
  const nextBtn = (label = '다음') => (
    <button type="button" className="btn ok grow" onClick={next}>
      {label}
    </button>
  );

  switch (id) {
    case 'welcome':
      body = (
        <>
          <div className="ob-hero">
            <img className="ob-logo" src={appIcon} alt="" width={88} height={88} />
            <h1 className="ob-title" tabIndex={-1} ref={headRef}>
              Lang Master
            </h1>
            <p className="ob-lead">영어와 일본어를 매일 함께</p>
          </div>
          <ul className="ob-points">
            <Point icon="clock" title="짧은 레슨">
              하루 몇 분, 한 번에 조금씩 배워요.
            </Point>
            <Point icon="brain" title="잊을 때쯤 복습">
              기억이 흐려질 무렵 다시 보여 줘서 오래 남아요.
            </Point>
            <Point icon="sparkles" title="Claude와 연습">
              롤플레이와 궁금한 점은 Claude 앱에서 이어서 해요.
            </Point>
          </ul>
        </>
      );
      foot = nextBtn('시작해 볼게요');
      break;

    case 'install':
      if (env.standalone) {
        body = (
          <>
            <StepHead headRef={headRef} title="홈 화면 앱으로 열었어요" sub="이제 오프라인에서도 쓸 수 있어요." />
            <div className="card ob-card ok">
              <Icon name="checkCircle" size={28} />
              <p className="small">기록은 이 휴대폰에만 저장돼요. 가끔 설정 › 백업에서 내보내 두면 더 안심이에요.</p>
            </div>
          </>
        );
        foot = (
          <>
            {back}
            {nextBtn()}
          </>
        );
      } else if (added) {
        body = (
          <>
            <StepHead headRef={headRef} title="홈 화면에서 열어 주세요" sub="Safari와 홈 화면 앱은 기록을 따로 저장해요." />
            <div className="card ob-card">
              <img className="ob-illus-app big" src={appIcon} alt="" width={72} height={72} />
              <p className="small">
                이 창은 닫고, 홈 화면에 생긴 <b>Lang Master</b> 아이콘을 눌러 시작해 주세요. 거기서 처음부터 차근차근 안내해 드릴게요.
              </p>
            </div>
          </>
        );
        foot = (
          <>
            <button type="button" className="btn ghost" onClick={() => setAdded(false)}>
              이전
            </button>
            <button type="button" className="btn text grow" onClick={next}>
              여기서 계속할게요
            </button>
          </>
        );
      } else {
        body = (
          <>
            <StepHead
              headRef={headRef}
              title={env.ios ? '홈 화면에 추가해 주세요' : '휴대폰에서는 홈 화면에 추가해요'}
              sub="기록은 이 휴대폰에만 저장돼요. 홈 화면 앱으로 쓰면 더 안전해요."
            />
            <div className="card ob-card">
              {env.ios ? (
                <InstallGuide />
              ) : (
                <p className="small">
                  iPhone이라면 Safari로 열고 공유 버튼 › 홈 화면에 추가를 눌러 주세요. 이 브라우저에서도 그대로 써 볼 수 있어요.
                </p>
              )}
            </div>
            <p className="small muted ob-note">Safari에서 쓰던 기록은 홈 화면 앱으로 옮겨지지 않아요. 처음부터 홈 화면 앱으로 시작하는 걸 추천해요.</p>
          </>
        );
        foot = env.ios ? (
          <div className="stack grow" style={{ gap: 6 }}>
            <button type="button" className="btn ok block" onClick={() => setAdded(true)}>
              홈 화면에 추가했어요
            </button>
            <button type="button" className="btn text block" onClick={next}>
              그냥 둘러볼게요
            </button>
          </div>
        ) : (
          <>
            {back}
            {nextBtn()}
          </>
        );
      }
      break;

    case 'goal':
      body = (
        <>
          <StepHead headRef={headRef} title="하루 목표를 골라 주세요" sub="설정에서 언제든 바꿀 수 있어요. 목표를 못 채운 날도 레슨 하나면 연속 기록이 이어져요." />
          <TierPicker value={tier} onChange={setTier} />
        </>
      );
      foot = (
        <>
          {back}
          {nextBtn()}
        </>
      );
      break;

    case 'order':
      body = (
        <>
          <StepHead headRef={headRef} title="어떤 언어부터 할까요?" sub="오늘 화면에서 이 순서로 보여 드려요. 두 언어를 모두 하면 보너스 XP가 있어요." />
          <LangOrderPicker value={order} onChange={setOrder} />
        </>
      );
      foot = (
        <>
          {back}
          {nextBtn()}
        </>
      );
      break;

    case 'sound':
      body = (
        <>
          <StepHead headRef={headRef} title="소리를 확인해요" sub="단어와 문장을 들으며 배워요. 볼륨을 올리고 눌러 보세요." />
          <div className="stack">
            {(['ja', 'en'] as const).map((lang) => (
              <div key={lang} className={`card ob-sound ${lang}`}>
                <button type="button" className={`btn ${lang} block`} onClick={() => play(lang)} disabled={sound[lang] === 'playing'}>
                  <Icon name={sound[lang] === 'playing' ? 'wave' : 'speaker'} size={22} /> {LANG_NAME[lang]} 들어보기
                </button>
                <TargetText text={SOUND_SAMPLES[lang]} lang={lang} className="ob-sample" />
                <p className="small muted" role="status">
                  {sound[lang] === 'playing'
                    ? '재생 중…'
                    : sound[lang] === 'novoice'
                      ? '이 기기에 음성이 없어요 — 글자로 학습할게요'
                      : sound[lang] === 'done'
                        ? '들렸나요? 안 들리면 볼륨과 무음 모드를 확인해 주세요.'
                        : ''}
                </p>
              </div>
            ))}
            <button type="button" className="btn ghost block" onClick={chime}>
              <Icon name="bolt" size={20} /> 효과음 들어보기
            </button>
            <p className="small muted">무음 모드에서는 효과음이 들리지 않을 수 있어요. 소리는 설정 › 소리에서 언제든 바꿀 수 있어요.</p>
          </div>
        </>
      );
      foot = (
        <>
          {back}
          {nextBtn()}
        </>
      );
      break;

    case 'pet':
      body = (
        <>
          <StepHead headRef={headRef} title="알을 하나 받았어요" sub="문제를 풀 때마다 조금씩 자라요. 첫 레슨을 마치면 알이 깨어나요." />
          <div className="ob-pet">
            <button
              type="button"
              className={`ob-pet-stage pt-stage ${skin === 'christmas' ? 'xm-pet-stage' : ''}`}
              aria-label="알 톡톡 두드리기"
              onClick={() => {
                setEggTaps((n) => n + 1);
                setEggHop(true);
              }}
            >
              <PixelPet
                stage={0}
                skin={skin}
                size={128}
                title="치즈냥이 알"
                motion={eggHop ? 'cheer' : 'idle'}
                motionKey={eggTaps}
                onMotionEnd={() => setEggHop(false)}
              />
            </button>
            <p className="ob-pet-caption">치즈냥이(치즈색 고양이)가 들어 있어요</p>
          </div>
          <PetNameField
            label="태어날 고양이의 이름"
            value={petName}
            error={petError}
            onSubmit={namePet}
            onChange={(v) => {
              setPetName(v);
              setPetError(null);
            }}
          />
          {skin === 'christmas' && (
            <p className="ob-xmas-note">
              <Icon name="snow" size={18} />
              <span>12월 1일~1월 6일에는 크리스마스 에디션이에요 · 설정에서 바꿀 수 있어요</span>
            </p>
          )}
        </>
      );
      foot = (
        <>
          {back}
          <button type="button" className="btn ok grow" onClick={namePet}>
            다음
          </button>
        </>
      );
      break;

    case 'finish':
      body = (
        <>
          <StepHead headRef={headRef} title="준비됐어요!" sub={`하루 목표 ${TIERS[tier].label} (${TIERS[tier].minutes}) · ${LANG_NAME[order[0]]} 먼저`} />
          <ul className="ob-points">
            <Point icon="ja" title="한글 발음은 처음에만">
              일본어 한글 발음은 첫 단원들에서만 보여요. 설정 › 일본어 표시에서 바꿀 수 있어요.
            </Point>
            <Point icon="download" title="가끔 백업해요">
              기록은 이 휴대폰에만 있어요. 설정 › 백업에서 파일로 내보내 둘 수 있어요.
            </Point>
            <Point icon="calendar" title="아침 7:30 알림">
              매일 아침 캘린더 알림이 와요. 알림을 보면 홈 화면의 Lang Master 아이콘으로 열어 주세요.
            </Point>
          </ul>
        </>
      );
      foot = (
        <>
          {back}
          <button type="button" className="btn ok grow" onClick={finish}>
            시작하기
          </button>
        </>
      );
      break;
  }

  return (
    <div className="ob">
      <ol className="ob-dots" aria-label={`${STEPS.length}단계 중 ${step + 1}단계`}>
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined} />
        ))}
      </ol>
      <div className="ob-body" key={id}>
        {body}
      </div>
      <div className="ob-foot">{foot}</div>
    </div>
  );
}
