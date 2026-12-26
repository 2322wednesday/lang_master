// 설정 (docs/SPEC.md §3.16): 학습 · 일본어 표시 · 소리 · 말하기 · 화면 (테마, 스킨) · 치즈냥이 (이름) · 홈 화면 위젯 · 백업 ·
// 나를 소개하기 (Claude 질문에 붙는 소개, settings.profile) · Claude · 진단 · 정보 · 초기화.
// Every control writes straight to settings through setSettings (persisted by the store).
import { useEffect, useId, useState } from 'react';
import type { Lang } from '../types/content';
import type { Settings as SettingsState } from '../types/state';
import { useStore } from '../state/store';
import { hashQuery, navigate, type Route } from '../lib/router';
import { dayKey } from '../lib/dates';
import { clearRevlog } from '../lib/revlog';
import { recognitionSupported } from '../lib/speech';
import { manifest } from '../lib/content';
import { useRecordings, voiceCredits } from '../lib/recordings';
import { skinChoicePatch } from '../lib/season';
import { disconnectWidget, useWidgetLink } from '../lib/widgetLink';
import { CAPS, LEARNER_PROFILE } from '../ai/templates';
import { DEFAULT_PET_NAME, eggCrackFor, validatePetName } from '../pet/pet';
import { PixelPet } from '../pet/PixelPet';
import { PetNameField } from '../petui/NameField';
import { shownStage } from '../petui/model';
import { useSkin } from '../petui/hooks';
import { SkinPicker } from '../components/Seasonal';
import { TopBar, MixedText, TargetText, toast } from '../components/ui';
import { confirmSheet } from '../components/common';
import { Icon } from '../components/Icon';
import { ControlRow, LangOrderPicker, LinkRow, Segmented, SettingsGroup, SwitchRow, TierPicker } from '../me/controls';
import { BackupSection } from '../me/BackupSection';
import { VoiceSettings } from '../me/VoiceSettings';
import { WidgetSection } from '../me/WidgetSettings';
import { appVersion, buildMode } from '../me/platform';
import { formatKoFullDate, formatNumber } from '../me/stats';

const DAY_MS = 86_400_000;

const KO_PRON_OPTIONS: { value: SettingsState['koPronMode']; label: string }[] = [
  { value: 'auto', label: '처음 단원만' },
  { value: 'always', label: '항상' },
  { value: 'never', label: '숨김' },
];

const KO_PRON_DESC: Record<SettingsState['koPronMode'], string> = {
  auto: '처음 단원에서만 보여요. 그 뒤로는 필요할 때 눌러서 볼 수 있어요.',
  always: '모든 단원에서 일본어 아래에 한글 발음을 보여 줘요.',
  never: '한글 발음을 보여 주지 않아요. 소리와 가나로만 익혀요.',
};

const THEME_OPTIONS: { value: SettingsState['theme']; label: string }[] = [
  { value: 'system', label: '시스템' },
  { value: 'light', label: '밝게' },
  { value: 'dark', label: '어둡게' },
];

const ROUTE_LABEL: Record<SettingsState['claude']['route'], string> = {
  universal: 'Claude 앱 링크',
  scheme: 'claude:// 앱 주소',
  copy: '복사해서 붙여넣기',
};

const LANG_NAME: Record<Lang, string> = { en: '영어', ja: '일본어' };

function set(patch: Partial<SettingsState>) {
  useStore.getState().setSettings(patch);
}

function LearningGroup() {
  const goalTier = useStore((s) => s.settings.goalTier);
  const langOrder = useStore((s) => s.settings.langOrder);
  const firstReview = useStore((s) => s.settings.firstReviewNextDay);
  const setFirst = (lang: Lang, v: boolean) => set({ firstReviewNextDay: { ...useStore.getState().settings.firstReviewNextDay, [lang]: v } });
  return (
    <SettingsGroup title="학습">
      <ControlRow stacked title="하루 목표" desc="언제든 바꿀 수 있어요. 목표를 못 채워도 연속 기록은 레슨 하나로 이어져요.">
        <TierPicker value={goalTier} onChange={(t) => set({ goalTier: t })} />
      </ControlRow>
      <ControlRow stacked title="학습 순서" desc="오늘 화면에서 먼저 보일 언어예요.">
        <LangOrderPicker value={langOrder} onChange={(o) => set({ langOrder: o })} />
      </ControlRow>
      {(['ja', 'en'] as const).map((lang) => (
        <SwitchRow
          key={lang}
          title={`${LANG_NAME[lang]} · 배운 다음 날 첫 복습`}
          desc={
            firstReview[lang]
              ? '레슨에서 새로 배운 항목을 다음 날 한 번 더 확인해요.'
              : '첫 복습 날짜를 기억 모델이 정해요. 며칠 뒤가 될 수도 있어요.'
          }
          checked={firstReview[lang]}
          onChange={(v) => setFirst(lang, v)}
        />
      ))}
    </SettingsGroup>
  );
}

function JapaneseGroup() {
  const koPronMode = useStore((s) => s.settings.koPronMode);
  const furigana = useStore((s) => s.settings.furigana);
  return (
    <SettingsGroup title="일본어 표시">
      <ControlRow stacked title="한글 발음" desc={KO_PRON_DESC[koPronMode]}>
        <Segmented label="한글 발음 표시" value={koPronMode} options={KO_PRON_OPTIONS} onChange={(v) => set({ koPronMode: v })} />
      </ControlRow>
      <SwitchRow title="후리가나" desc="한자 위에 읽는 법을 작게 보여 줘요." checked={furigana} onChange={(v) => set({ furigana: v })} />
      <div className="me-row stacked">
        <span className="me-row-desc">미리 보기</span>
        <TargetText text="{日本語|にほんご}を{勉強|べんきょう}しています。" lang="ja" className="me-furigana" />
      </div>
    </SettingsGroup>
  );
}

function SoundGroup() {
  const sound = useStore((s) => s.settings.sound);
  const autoplay = useStore((s) => s.settings.autoplayAudio);
  return (
    <SettingsGroup title="소리">
      <SwitchRow title="효과음" desc="정답·오답·완료 소리예요. 무음 모드에서는 들리지 않을 수 있어요." checked={sound} onChange={(v) => set({ sound: v })} />
      <SwitchRow title="자동 재생" desc="새 카드와 듣기 문제에서 소리를 바로 들려줘요." checked={autoplay} onChange={(v) => set({ autoplayAudio: v })} />
      <VoiceSettings />
    </SettingsGroup>
  );
}

function SpeakingGroup() {
  const speaking = useStore((s) => s.settings.speaking);
  const autoScore = useStore((s) => s.settings.speechAutoScore);
  const [srOk] = useState(recognitionSupported);
  return (
    <SettingsGroup title="말하기">
      <SwitchRow title="말하기 카드" desc="레슨에 소리 내어 말해 보는 카드를 넣어요." checked={speaking} onChange={(v) => set({ speaking: v })} />
      <SwitchRow
        title={
          <>
            자동 채점 <span className="pill purple me-beta">베타</span>
          </>
        }
        desc={srOk ? '말한 내용을 음성 인식으로 들어 보고 비슷한 정도를 알려 줘요.' : '이 기기·브라우저에서는 음성 인식을 쓸 수 없어요.'}
        checked={autoScore && srOk}
        disabled={!srOk}
        onChange={(v) => set({ speechAutoScore: v })}
      />
      {autoScore && srOk && (
        <div className="me-row stacked">
          <p className="me-note warn">
            <Icon name="alert" size={18} />
            <span>
              iPhone 홈 화면 앱에서는 음성 인식이 처음 한 번만 되거나 멈출 수 있어요. 결과는 참고만 하고, 등급은 직접 골라 주세요. 설정 › Siri 및 받아쓰기가 켜져 있어야 해요.
            </span>
          </p>
        </div>
      )}
    </SettingsGroup>
  );
}

function ScreenGroup() {
  const theme = useStore((s) => s.settings.theme);
  const skin = useSkin();
  return (
    <SettingsGroup title="화면">
      <ControlRow stacked title="테마" desc="시스템을 고르면 iPhone의 밝기 모드를 따라가요.">
        <Segmented label="테마" value={theme} options={THEME_OPTIONS} onChange={(v) => set({ theme: v })} />
      </ControlRow>
      <ControlRow stacked title="스킨" desc="12월 1일~1월 6일에는 크리스마스 에디션이 저절로 켜져요. 여기서 고르면 고른 스킨을 계속 써요.">
        <SkinPicker value={skin} onChange={(v) => set(skinChoicePatch(v))} />
      </ControlRow>
    </SettingsGroup>
  );
}

function PetGroup() {
  const pet = useStore((s) => s.pet);
  const saved = pet?.name ?? DEFAULT_PET_NAME;
  const totalXp = useStore((s) => s.stats.totalXp);
  const skin = useSkin();
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setDraft(saved);
    setError(null);
  }, [saved]);
  const check = validatePetName(draft);
  const dirty = !check.ok || check.name !== saved;
  const save = () => {
    const c = validatePetName(draft);
    if (!c.ok) {
      setError(c.error);
      return;
    }
    useStore.getState().namePet(c.name);
    setDraft(c.name);
    toast('이름을 바꿨어요');
  };
  const stage = shownStage(pet, totalXp); // not grown ahead of its celebration (it replays on 오늘)
  return (
    <SettingsGroup title="치즈냥이">
      <div className="me-row stacked">
        <div className="pt-set">
          <span className="pt-set-pet" aria-hidden="true">
            <PixelPet stage={stage} eggCrack={eggCrackFor(totalXp)} skin={skin} size={64} motion="none" />
          </span>
          <PetNameField
            value={draft}
            error={error}
            onSubmit={save}
            onChange={(v) => {
              setDraft(v);
              setError(null);
            }}
          />
        </div>
        <button type="button" className="btn ok block" disabled={!dirty} onClick={save}>
          이름 저장
        </button>
      </div>
    </SettingsGroup>
  );
}

const PROFILE_MAX = CAPS.learner_profile;

function ProfileField({ lang }: { lang: Lang }) {
  const id = useId();
  const value = useStore((s) => s.settings.profile?.[lang] ?? '');
  const onChange = (v: string) => {
    const cur = useStore.getState().settings.profile ?? {};
    set({ profile: { ...cur, [lang]: v.trim() ? v : undefined } });
  };
  return (
    <div className="me-row stacked">
      <span className="me-row-text">
        <label className="me-row-title" htmlFor={id}>
          {LANG_NAME[lang]} 질문에 붙는 소개
        </label>
        <span className="me-row-desc">비워 두면 기본 소개를 써요.</span>
      </span>
      <textarea
        id={id}
        className="textarea pt-profile"
        rows={3}
        maxLength={PROFILE_MAX}
        value={value}
        placeholder={`기본: ${LEARNER_PROFILE[lang]}`}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
      <span className="pt-profile-count" aria-live="off">
        {Array.from(value).length}/{PROFILE_MAX}
      </span>
    </div>
  );
}

function ProfileGroup() {
  return (
    <SettingsGroup
      title="나를 소개하기"
      footer="Claude에게 질문을 보낼 때 맨 앞에 붙는 소개예요. 이 휴대폰에만 저장되고, 백업 파일에만 함께 들어가요."
    >
      <ProfileField lang="en" />
      <ProfileField lang="ja" />
    </SettingsGroup>
  );
}

function ClaudeGroup() {
  const claude = useStore((s) => s.settings.claude);
  const [now] = useState(() => Date.now());
  const stale = !!claude.testedAt && now - claude.testedAt > 60 * DAY_MS;
  const struggling = (claude.fails ?? 0) >= 2;
  return (
    <SettingsGroup title="Claude">
      <div className="me-row stacked">
        <span className="me-row-text">
          <span className="me-row-title">연결 상태</span>
          <span className="me-row-desc">
            {claude.testedAt
              ? `${formatKoFullDate(dayKey(claude.testedAt))}에 테스트했어요${claude.ios ? ` · iOS ${claude.ios}` : ''}`
              : '아직 연결 테스트를 하지 않았어요. 한 번 해 두면 Claude가 더 잘 열려요.'}
          </span>
        </span>
        <dl className="me-kv">
          <dt>여는 방법</dt>
          <dd>{ROUTE_LABEL[claude.route]}</dd>
          <dt>링크 길이 한도</dt>
          <dd>{formatNumber(claude.maxUrlLen)}자</dd>
          <dt>Safari로 열기</dt>
          <dd>{claude.safariOk === true ? '돼요' : claude.safariOk === false ? '안 돼요' : '확인 전'}</dd>
        </dl>
        {(struggling || stale) && (
          <p className="me-note">
            <Icon name="info" size={18} />
            <span>
              {struggling ? '최근 Claude가 잘 열리지 않았어요. 연결 테스트를 다시 해 보세요.' : '테스트한 지 두 달이 지났어요. Claude 앱이 바뀌었을 수 있으니 다시 확인해 보세요.'}
            </span>
          </p>
        )}
      </div>
      <LinkRow
        href="#/claude-test"
        icon="sparkles"
        title={claude.testedAt ? '연결 테스트 다시 하기' : '연결 테스트 하기'}
        desc="질문이 Claude 입력창에 잘 들어가는지 확인해요."
      />
    </SettingsGroup>
  );
}

function InfoGroup() {
  const generated = Date.parse(manifest.generatedAt);
  const recorded = useRecordings((s) => !!s.status?.total); // read by 소리 above
  const credits = recorded ? voiceCredits() : [];
  const widget = useWidgetLink((s) => s.status === 'on');
  return (
    <SettingsGroup title="정보">
      <ControlRow title="앱 버전" desc={buildMode() === 'production' ? undefined : `빌드 모드: ${buildMode()}`}>
        <span className="me-row-value">{appVersion()}</span>
      </ControlRow>
      <ControlRow title="학습 콘텐츠" desc={Number.isNaN(generated) ? undefined : `${formatKoFullDate(dayKey(generated))}에 만들었어요`}>
        <span className="me-row-value">{manifest.version}</span>
      </ControlRow>
      <div className="me-row stacked">
        <p className="me-row-desc">
          {`복습 일정은 FSRS(ts-fsrs)로 계산하고, 소리는 ${recorded ? '미리 녹음한 AI 음성과 ' : ''}기기에 들어 있는 음성을 써요. 콘텐츠와 앱은 Claude Code로 만들었어요. 기록은 서버 없이 이 기기에만 저장돼요.${widget ? ' 위젯에 보여 줄 연속 기록과 치즈냥이 단계, 스킨만 내 GitHub 파일로 보내요.' : ''}`}
        </p>
        {credits.length > 0 && (
          <p className="me-row-desc">
            <MixedText text={`음성: ${credits.join(' · ')}`} lang="ja" />
          </p>
        )}
      </div>
    </SettingsGroup>
  );
}

function ResetGroup() {
  const [busy, setBusy] = useState(false);
  const widget = useWidgetLink((s) => s.status === 'on');
  const reset = async () => {
    const first = await confirmSheet({
      title: '모든 기록을 지울까요?',
      body: (
        <span className="me-words">
          카드, 연속 기록, XP, 오답 노트, 설정이 모두 지워지고 처음 화면으로 돌아가요. 치즈냥이도 새 알부터 다시 시작해요.
          {widget && ' 홈 화면 위젯과의 연결도 끊겨요. GitHub에는 토큰과 파일의 예전 내용이 남으니, 그것까지 없애려면 GitHub에서 지워 주세요.'}{' '}
          백업 파일이 있다면 나중에 다시 불러올 수 있어요.
        </span>
      ),
      ok: '다음',
      tone: 'bad',
    });
    if (!first) return;
    let second: boolean;
    let asked: number;
    do {
      asked = Date.now();
      second = await confirmSheet({
        title: '정말 지울까요?',
        body: '지운 기록은 되돌릴 수 없어요.',
        ok: '모두 지우기',
        cancel: '그만두기',
        tone: 'bad',
      });
    } while (second && Date.now() - asked < 500); // it stands where 다음 was: the second tap of a double tap only asks again
    if (!second) return;
    setBusy(true);
    try {
      // the token goes first: a phone that refuses this would keep all the rest too. GitHub is told while that is deleted.
      const { told } = await disconnectWidget();
      await useStore.getState().resetAll();
      await clearRevlog();
      toast('모든 기록을 지웠어요');
      navigate('/onboarding', { replace: true });
      if (!(await told)) toast('모든 기록을 지웠어요. 위젯의 GitHub 파일은 비우지 못해서 예전 연속 기록이 남아 있을 수 있어요.', 5000);
    } catch {
      toast('지우지 못했어요. 앱을 다시 열고 시도해 주세요.', 3500);
      setBusy(false);
    }
  };
  return (
    <SettingsGroup title="초기화">
      <div className="me-row stacked">
        <p className="me-row-desc">새로 시작하고 싶을 때만 쓰세요. 지우기 전에 백업해 두면 언제든 되돌릴 수 있어요.</p>
        <button type="button" className="btn ghost block me-danger" onClick={() => void reset()} disabled={busy}>
          <Icon name="trash" size={20} /> 모든 기록 지우기
        </button>
      </div>
    </SettingsGroup>
  );
}

export default function Settings({ route }: { route: Route }) {
  // "#/settings?section=backup" or "…=widget" (the hash router cannot carry a second "#backup" fragment)
  const section = hashQuery().get('section');

  useEffect(() => {
    if (section !== 'backup' && section !== 'widget') return;
    const t = window.setTimeout(() => document.getElementById(section)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
    return () => window.clearTimeout(t);
  }, [section, route]);

  return (
    <>
      <TopBar title="설정" back="/me" />
      <div className="me-page me-settings">
        <LearningGroup />
        <JapaneseGroup />
        <SoundGroup />
        <SpeakingGroup />
        <ScreenGroup />
        <PetGroup />
        <WidgetSection highlight={section === 'widget'} />
        <BackupSection highlight={section === 'backup'} />
        <ProfileGroup />
        <ClaudeGroup />
        <SettingsGroup title="진단">
          <LinkRow href="#/diagnostics" icon="info" title="진단 정보" desc="소리·저장 공간·음성 인식 상태를 확인하고 복사해요." />
        </SettingsGroup>
        <InfoGroup />
        <ResetGroup />
      </div>
    </>
  );
}
