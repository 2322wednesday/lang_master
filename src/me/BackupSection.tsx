// 설정 › 백업 (docs/SPEC.md §3.16, docs/research/ios-pwa.md §4 "Backup").
// Export: the JSON File is built inside the tap and handed to navigator.share({files}) before any
// await (share() needs — and consumes — the tap's user activation); without file sharing the JSON
// goes to the clipboard, also inside the tap. Never <a download> (it can trap a Home Screen app).
// Import: file picker or paste → validate → confirm → importState + importRevlog.
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useStore, persistNow } from '../state/store';
import { exportRevlog, importRevlog, type RevRow } from '../lib/revlog';
import { dayKey, diffDays, formatKoDate } from '../lib/dates';
import { copyNow } from '../ai/handoff';
import { confirmSheet } from '../components/common';
import { toast } from '../components/ui';
import { Icon } from '../components/Icon';
import { buildBackup, parseBackup, type BackupInfo } from './backup';
import { SettingsGroup, Segmented } from './controls';
import { appVersion, persistState, type PersistState } from './platform';
import { formatKoFullDate, formatNumber } from './stats';

const REMIND_OPTIONS = [
  { value: 3, label: '3일' },
  { value: 7, label: '7일' },
  { value: 14, label: '14일' },
  { value: 0, label: '끔' },
];

function isAbortError(e: unknown): boolean {
  return typeof e === 'object' && e !== null && 'name' in e && (e as { name: unknown }).name === 'AbortError';
}

/** File sharing (Web Share Level 2) is available for this file. */
function canShareFile(file: File): boolean {
  try {
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function probeFileShare(): boolean {
  try {
    return canShareFile(new File(['{}'], 'lang-master-backup.json', { type: 'application/json' }));
  } catch {
    return false;
  }
}

function agoLabel(at: number): string {
  const n = diffDays(dayKey(at), dayKey());
  if (n <= 0) return '오늘';
  if (n === 1) return '어제';
  return `${n}일 전`;
}

function BackupSummary({ info }: { info: BackupInfo }) {
  const when = info.exportedAt ? formatKoFullDate(dayKey(info.exportedAt)) : '날짜 정보 없음';
  return (
    <div className="stack" style={{ gap: 8 }}>
      <p>
        이 기기의 지금 기록이 모두 백업 내용으로 바뀌어요. 되돌리려면 지금 기록을 먼저 내보내 두세요.
      </p>
      <dl className="me-kv">
        <dt>백업 날짜</dt>
        <dd>{when}</dd>
        <dt>카드</dt>
        <dd>{formatNumber(info.cards)}개</dd>
        <dt>총 XP</dt>
        <dd>{formatNumber(info.totalXp)}</dd>
        <dt>공부한 날</dt>
        <dd>{formatNumber(info.studyDays)}일</dd>
        <dt>복습 기록</dt>
        <dd>{info.revlogRows ? `${formatNumber(info.revlogRows)}개` : '없음'}</dd>
      </dl>
    </div>
  );
}

export function BackupSection({ highlight }: { highlight?: boolean }) {
  const lastBackupAt = useStore((s) => s.progress.lastBackupAt);
  const remindDays = useStore((s) => s.settings.backupRemindDays);
  const hasData = useStore((s) => Object.keys(s.cards).length > 0 || s.stats.totalXp > 0);
  const [revlog, setRevlog] = useState<Record<string, RevRow[]> | null>(null);
  const [revlogFailed, setRevlogFailed] = useState(false);
  const [persist, setPersist] = useState<PersistState | null>(null);
  const [copyHelp, setCopyHelp] = useState(false);
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [fileShare] = useState(probeFileShare);
  const fileRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    exportRevlog().then(
      (r) => alive.current && setRevlog(r),
      () => {
        if (!alive.current) return;
        setRevlog({});
        setRevlogFailed(true);
      },
    );
    void persistState().then((p) => alive.current && setPersist(p));
    return () => {
      alive.current = false;
    };
  }, []);

  /** Built inside the tap from the current state and the revlog read on mount. */
  const backupJson = () => {
    const { json, fileName } = buildBackup(useStore.getState().snapshot(), revlog ?? {}, appVersion());
    return { json, fileName };
  };

  const copyJson = (json: string) => {
    void copyNow(json).then((ok) => {
      if (ok) {
        useStore.getState().markBackup();
        if (alive.current) setCopyHelp(true);
        toast('백업 내용을 복사했어요');
      } else toast('복사에 실패했어요. 잠시 뒤 다시 눌러 주세요.', 3200);
    });
  };

  const exportNow = () => {
    if (!revlog) return;
    const { json, fileName } = backupJson();
    let file: File | null = null;
    try {
      file = new File([json], fileName, { type: 'application/json' });
    } catch {
      file = null;
    }
    if (file && canShareFile(file)) {
      // no await before share(): it must run inside this tap
      navigator.share({ files: [file], title: 'Lang Master 백업' }).then(
        () => {
          useStore.getState().markBackup();
          toast('백업 파일을 내보냈어요');
        },
        (err: unknown) => {
          if (isAbortError(err)) return;
          toast("공유하지 못했어요 · 'JSON으로 복사'로 백업해 주세요", 3500);
        },
      );
      return;
    }
    copyJson(json);
  };

  const copyOnly = () => {
    if (!revlog) return;
    copyJson(backupJson().json);
  };

  const importText = async (text: string) => {
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      toast(parsed.error, 3500);
      return;
    }
    const ok = await confirmSheet({
      title: '지금 기록을 덮어써요',
      body: <BackupSummary info={parsed.info} />,
      ok: '덮어쓰고 불러오기',
      cancel: '취소',
      tone: 'bad',
    });
    if (!ok) return;
    setBusy(true);
    try {
      useStore.getState().importState(parsed.raw);
      // the backup replaces everything: one without a review log leaves an empty log, not the old one
      await importRevlog(parsed.revlog ?? {});
      await persistNow();
      toast('백업을 불러왔어요');
      if (alive.current) setPaste('');
    } catch (err) {
      toast(err instanceof Error && err.message ? err.message : '불러오지 못했어요. 파일을 확인해 주세요.', 3500);
    } finally {
      if (alive.current) setBusy(false);
    }
    exportRevlog().then(
      (r) => alive.current && setRevlog(r),
      () => undefined,
    );
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = ''; // picking the same file again fires change again
    if (!file) return;
    file.text().then(
      (text) => void importText(text),
      () => toast('파일을 읽지 못했어요.'),
    );
  };

  const fromClipboard = () => {
    if (!navigator.clipboard?.readText) return;
    navigator.clipboard.readText().then(
      (text) => {
        if (!text.trim()) toast('클립보드가 비어 있어요.');
        else void importText(text);
      },
      () => toast('클립보드를 읽지 못했어요. 아래 칸을 길게 눌러 붙여넣어 주세요.', 3500),
    );
  };

  const age = lastBackupAt ? diffDays(dayKey(lastBackupAt), dayKey()) : null;
  const due = hasData && remindDays > 0 && (age === null || age >= remindDays);
  const canReadClipboard = typeof navigator !== 'undefined' && !!navigator.clipboard?.readText;

  return (
    <SettingsGroup title="백업" id="backup" className={`me-backup ${highlight ? 'flash' : ''}`}>
      <div className="me-row stacked">
        <span className="me-row-text">
          <span className="me-row-title">마지막 백업</span>
          <span className="me-row-desc">
            {lastBackupAt ? `${formatKoDate(dayKey(lastBackupAt))} · ${agoLabel(lastBackupAt)}` : '아직 백업하지 않았어요.'}
          </span>
        </span>
        {due && (
          <p className="me-note">
            <Icon name="info" size={18} />
            <span>{lastBackupAt ? `백업한 지 ${age}일이 지났어요. 지금 한 번 내보내 둘까요?` : '기록은 이 휴대폰에만 있어요. 한 번 내보내 두면 안심이에요.'}</span>
          </p>
        )}
        <div className="stack" style={{ gap: 10 }}>
          <button type="button" className="btn en block" onClick={exportNow} disabled={!revlog || busy}>
            <Icon name={fileShare ? 'share' : 'copy'} size={20} />
            {!revlog ? '백업 준비 중…' : fileShare ? '백업 파일 내보내기' : '백업 내용 복사하기'}
          </button>
          <p className="me-row-desc">
            {fileShare
              ? "공유 시트에서 '파일에 저장'을 고르면 iCloud Drive나 이 iPhone에 보관돼요."
              : '이 브라우저는 파일 공유를 지원하지 않아요. 복사한 내용을 메모나 파일 앱에 붙여넣어 보관해 주세요.'}
          </p>
          {fileShare && (
            <button type="button" className="btn text" onClick={copyOnly} disabled={!revlog || busy}>
              <Icon name="copy" size={20} /> JSON으로 복사
            </button>
          )}
          {copyHelp && (
            <p className="me-note ok">
              <Icon name="checkCircle" size={18} />
              <span>복사했어요. 메모 앱이나 파일 앱에 붙여넣어 저장해 두세요. 되돌릴 때는 아래 칸에 붙여넣으면 돼요.</span>
            </p>
          )}
          {revlogFailed && <p className="me-row-desc">복습 기록을 읽지 못해 학습 상태만 백업돼요.</p>}
        </div>
      </div>

      <div className="me-row stacked">
        <span className="me-row-text">
          <span className="me-row-title">백업 불러오기</span>
          <span className="me-row-desc">불러오면 이 기기의 지금 기록을 덮어써요. 먼저 확인을 물어봐요.</span>
        </span>
        <div className="stack" style={{ gap: 10 }}>
          <button type="button" className="btn ghost block" onClick={() => fileRef.current?.click()} disabled={busy}>
            <Icon name="upload" size={20} /> 백업 파일 고르기
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="me-sr" tabIndex={-1} aria-hidden="true" onChange={onFile} />
          {canReadClipboard && (
            <button type="button" className="btn ghost block" onClick={fromClipboard} disabled={busy}>
              <Icon name="copy" size={20} /> 클립보드에서 불러오기
            </button>
          )}
          <label className="field">
            <span className="me-row-desc">또는 백업 내용을 여기에 붙여넣기</span>
            <textarea
              className="textarea me-backup-paste"
              value={paste}
              onChange={(e) => setPaste(e.currentTarget.value)}
              placeholder='{"app":"lang-master", …}'
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </label>
          <button type="button" className="btn ghost block" onClick={() => void importText(paste)} disabled={busy || !paste.trim()}>
            붙여넣은 내용 불러오기
          </button>
        </div>
      </div>

      <div className="me-row stacked">
        <span className="me-row-text">
          <span className="me-row-title">백업 알림</span>
          <span className="me-row-desc">마지막 백업 뒤 이만큼 지나면 오늘 화면에서 알려 드려요.</span>
        </span>
        <Segmented label="백업 알림 주기" value={remindDays} options={REMIND_OPTIONS} onChange={(v) => useStore.getState().setSettings({ backupRemindDays: v })} />
      </div>

      <div className="me-row stacked">
        <p className="me-row-desc">
          {persist === 'granted'
            ? '이 기기에 기록을 오래 보관하도록 허용됐어요. '
            : persist === 'not-granted'
              ? '저장 공간은 브라우저가 관리해요. 가끔 백업해 두면 안심이에요. '
              : ''}
          홈 화면 아이콘을 지우면 기록도 함께 지워질 수 있어요. 지우기 전에 꼭 백업해 주세요.
        </p>
      </div>
    </SettingsGroup>
  );
}
