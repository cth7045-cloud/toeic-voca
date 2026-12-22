import React, { useEffect, useRef, useState } from 'react';
import { Volume2, X } from 'lucide-react';
import { ACCENT_META, speakWord } from '../lib/tts';
import { useBackClose } from '../lib/useBackClose';
import { isValidBackup } from '../store/useVocaStore';
import type { AccentCode, VocaSettings, VocaState } from '../types/voca';
import { Button, IconButton, Segmented, Switch } from './ui';

const ACCENTS = (['US', 'UK', 'AU'] as AccentCode[]).map((a) => [a, ACCENT_META[a].ko] as const);
const RATES = [
  [0.85, '느리게'],
  [1, '보통'],
  [1.15, '빠르게'],
] as const;
const GOALS = [
  [30, '30개'],
  [50, '50개'],
  [100, '100개'],
] as const;

interface SettingsSheetProps {
  state: VocaState;
  onUpdateSettings: (patch: Partial<VocaSettings>) => void;
  onImportState: (data: Partial<VocaState>) => void;
  onResetProgress: () => void;
  onClose: () => void;
}

const BACKUP_KIND = 'lexikon-toeic-voca-backup';

function todayStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

const Group: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="mt-6">
    <h3 className="px-1 text-sm font-bold text-muted">{title}</h3>
    <div className="mt-2 divide-y divide-line rounded-[20px] border border-line bg-card px-4">
      {children}
    </div>
  </section>
);

const Row: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({
  label,
  hint,
  children,
}) => (
  <div className="flex min-h-[3.75rem] items-center justify-between gap-4 py-3">
    <div className="min-w-0">
      <p className="text-base font-semibold">{label}</p>
      {hint && <p className="mt-0.5 text-[0.8125rem] leading-snug text-muted">{hint}</p>}
    </div>
    {children}
  </div>
);

const Stack: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({
  label,
  hint,
  children,
}) => (
  <div className="py-3.5">
    <p className="text-base font-semibold">{label}</p>
    {hint && <p className="mt-0.5 text-[0.8125rem] leading-snug text-muted">{hint}</p>}
    <div className="mt-2.5">{children}</div>
  </div>
);

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  state,
  onUpdateSettings,
  onImportState,
  onResetProgress,
  onClose,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<Partial<VocaState> | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const s = state.settings;

  // 휴대폰 뒤로가기를 누르면 설정만 닫힌다
  useBackClose(true, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const exportBackup = () => {
    const payload = { kind: BACKUP_KIND, savedAt: new Date().toISOString(), state };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `토익단어_백업_${todayStamp()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('백업 파일을 내려받았어요. 다른 기기에서 "백업 불러오기"로 옮길 수 있어요.');
  };

  const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const data =
        parsed && typeof parsed === 'object' && 'state' in (parsed as Record<string, unknown>)
          ? (parsed as { state: unknown }).state
          : parsed;
      if (!isValidBackup(data)) {
        setMessage('이 파일은 토익 단어 백업 파일이 아니에요.');
        return;
      }
      setPendingImport(data);
      setMessage(null);
    } catch {
      setMessage('파일을 읽지 못했어요. 이 사이트에서 내려받은 백업 파일인지 확인해 주세요.');
    }
  };

  const learnedCount = pendingImport?.progress ? Object.keys(pendingImport.progress).length : 0;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center" role="dialog" aria-modal="true" aria-label="설정">
      <button
        type="button"
        aria-label="설정 닫기"
        onClick={onClose}
        className="animate-fade-in absolute inset-0 bg-black/45"
      />
      <div className="animate-sheet-up relative max-h-[92dvh] w-full max-w-[480px] overflow-y-auto overscroll-contain rounded-t-3xl bg-paper px-4 pb-[max(2rem,env(safe-area-inset-bottom))] text-ink">
        <div className="sticky top-0 z-10 -mx-4 flex h-16 items-center justify-between bg-paper pr-2 pl-5">
          <h2 className="text-xl font-extrabold">설정</h2>
          <IconButton label="닫기" onClick={onClose}>
            <X className="h-5 w-5" />
          </IconButton>
        </div>

        <div className="-mt-6">
          <Group title="발음">
            <Stack label="영어 억양">
              <div className="flex items-center gap-2">
                <Segmented
                  label="영어 억양"
                  options={ACCENTS}
                  value={s.accent}
                  onChange={(accent) => onUpdateSettings({ accent })}
                  className="flex-1"
                />
                <IconButton
                  label="발음 들어 보기"
                  onClick={() =>
                    speakWord('schedule, invoice, itinerary, postpone', { accent: s.accent, rate: s.speechRate })
                  }
                  className="bg-subtle text-ink"
                >
                  <Volume2 className="h-5 w-5" />
                </IconButton>
              </div>
            </Stack>
            <Stack label="읽는 속도">
              <Segmented
                label="읽는 속도"
                options={RATES}
                value={s.speechRate as (typeof RATES)[number][0]}
                onChange={(speechRate) => onUpdateSettings({ speechRate })}
              />
            </Stack>
            <Row label="카드를 넘기면 바로 읽어 주기">
              <Switch on={s.autoSpeak} label="카드를 넘기면 바로 읽어 주기" onClick={() => onUpdateSettings({ autoSpeak: !s.autoSpeak })} />
            </Row>
          </Group>

          <Group title="학습">
            <Stack label="하루 목표" hint="같은 단어는 하루에 한 번만 세요.">
              <Segmented
                label="하루 목표"
                options={GOALS}
                value={s.dailyGoalWords as (typeof GOALS)[number][0]}
                onChange={(dailyGoalWords) => onUpdateSettings({ dailyGoalWords })}
              />
            </Stack>
            <Row label="맞히면 바로 다음 문제" hint="퀴즈와 빈칸에서 정답을 고르면 1초 뒤에 넘어가요.">
              <Switch
                on={Boolean(s.autoAdvance)}
                label="맞히면 바로 다음 문제"
                onClick={() => onUpdateSettings({ autoAdvance: !s.autoAdvance })}
              />
            </Row>
          </Group>

          <Group title="기록 백업">
            <div className="py-4">
              <p className="text-[0.9375rem] leading-relaxed text-soft">
                암기 기록은 이 휴대폰에만 저장돼요. 휴대폰을 바꾸거나 브라우저 기록을 지우기 전에 백업 파일을 받아
                두세요.
              </p>
              <div className="mt-3.5 flex gap-2.5">
                <Button tone="plain" className="flex-1" onClick={exportBackup}>
                  백업 받기
                </Button>
                <Button tone="plain" className="flex-1" onClick={() => fileRef.current?.click()}>
                  백업 불러오기
                </Button>
                <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onPickFile} />
              </div>

              {pendingImport && (
                <Confirm
                  title={`백업에 단어 ${learnedCount.toLocaleString()}개의 기록이 있어요. 지금 기록을 이 백업으로 바꿀까요?`}
                  note="지금 이 휴대폰에 있는 기록은 없어져요."
                  yes="바꾸기"
                  onNo={() => setPendingImport(null)}
                  onYes={() => {
                    onImportState(pendingImport);
                    setPendingImport(null);
                    setMessage('백업을 불러왔어요.');
                  }}
                />
              )}
              {message && (
                <p role="status" className="mt-3 text-sm font-semibold text-green">
                  {message}
                </p>
              )}
            </div>
          </Group>

          <div className="mt-6">
            {confirmReset ? (
              <Confirm
                title="암기 기록을 모두 지울까요?"
                note="외운 단어, 별표, 복습 날짜가 모두 없어지고 되돌릴 수 없어요. 설정은 그대로예요."
                yes="모두 지우기"
                onNo={() => setConfirmReset(false)}
                onYes={() => {
                  onResetProgress();
                  setConfirmReset(false);
                  setMessage('기록을 모두 지웠어요.');
                }}
              />
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-12 px-2 text-[0.9375rem] font-semibold text-accent"
              >
                암기 기록 모두 지우기
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const Confirm: React.FC<{
  title: string;
  note: string;
  yes: string;
  onYes: () => void;
  onNo: () => void;
}> = ({ title, note, yes, onYes, onNo }) => (
  <div role="alertdialog" aria-label={title} className="mt-3 rounded-2xl bg-accent-soft p-4">
    <p className="text-base leading-snug font-bold">{title}</p>
    <p className="mt-1 text-sm leading-snug text-soft">{note}</p>
    <div className="mt-3.5 flex gap-2.5">
      <Button tone="plain" className="flex-1" onClick={onNo}>
        취소
      </Button>
      <Button tone="danger" className="flex-1" onClick={onYes}>
        {yes}
      </Button>
    </div>
  </div>
);
