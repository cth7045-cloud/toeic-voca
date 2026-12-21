import React, { useEffect, useRef, useState } from 'react';
import { Volume2, X } from 'lucide-react';
import { ACCENT_META, speakWord } from '../lib/tts';
import { isValidBackup } from '../store/useVocaStore';
import type { AccentCode, VocaSettings, VocaState } from '../types/voca';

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

const Row: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({
  label,
  hint,
  children,
}) => (
  <div className="flex items-center justify-between gap-3 py-3.5">
    <div className="min-w-0">
      <p className="text-[13.5px] font-bold text-[var(--ink)]">{label}</p>
      {hint && <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">{hint}</p>}
    </div>
    <div className="flex shrink-0 items-center gap-3">{children}</div>
  </div>
);

const Choice: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({
  active,
  onClick,
  children,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`text-[12.5px] font-semibold ${
      active ? 'text-[var(--accent)] underline underline-offset-4' : 'text-[var(--muted)]'
    }`}
  >
    {children}
  </button>
);

const Toggle: React.FC<{ on: boolean; onClick: () => void; label: string }> = ({
  on,
  onClick,
  label,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    onClick={onClick}
    className="text-[12.5px] font-semibold"
    style={{ color: on ? 'var(--accent)' : 'var(--muted)' }}
  >
    {on ? '켜짐' : '꺼짐'}
  </button>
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
        className="absolute inset-0 bg-black/35"
      />
      <div className="animate-fade-up relative max-h-[88vh] w-full max-w-[440px] overflow-y-auto border-t-2 border-[var(--line-strong)] bg-[var(--paper)] px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[var(--ink)]">
        <div className="flex items-center justify-between border-b border-[var(--line-strong)] pb-3">
          <h2 className="text-[17px] font-extrabold">설정</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="text-[var(--muted)] hover:text-[var(--ink)]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="pt-4 text-[11.5px] font-semibold tracking-[0.06em] text-[var(--muted)]">발음</p>
        <div className="divide-y divide-[var(--line)]">
          <Row label="발음 억양">
            {(['US', 'UK', 'AU'] as AccentCode[]).map((ac) => (
              <Choice key={ac} active={s.accent === ac} onClick={() => onUpdateSettings({ accent: ac })}>
                {ACCENT_META[ac].ko}
              </Choice>
            ))}
            <button
              type="button"
              aria-label="발음 들어 보기"
              onClick={() =>
                speakWord('schedule, invoice, itinerary, postpone', { accent: s.accent, rate: s.speechRate })
              }
              className="text-[var(--ink)] hover:text-[var(--accent)]"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </Row>
          <Row label="읽는 속도">
            {[0.85, 1.0, 1.15].map((r) => (
              <Choice key={r} active={s.speechRate === r} onClick={() => onUpdateSettings({ speechRate: r })}>
                {r === 0.85 ? '느리게' : r === 1.0 ? '보통' : '빠르게'}
              </Choice>
            ))}
          </Row>
          <Row label="카드 넘길 때 자동 발음">
            <Toggle on={s.autoSpeak} label="카드 자동 발음" onClick={() => onUpdateSettings({ autoSpeak: !s.autoSpeak })} />
          </Row>
        </div>

        <p className="pt-5 text-[11.5px] font-semibold tracking-[0.06em] text-[var(--muted)]">학습</p>
        <div className="divide-y divide-[var(--line)]">
          <Row label="하루 목표" hint="화면 위쪽 숫자는 오늘 공부한 단어 수예요. 같은 단어는 하루에 한 번만 셉니다.">
            {[30, 50, 100].map((g) => (
              <Choice key={g} active={s.dailyGoalWords === g} onClick={() => onUpdateSettings({ dailyGoalWords: g })}>
                {g}단어
              </Choice>
            ))}
          </Row>
          <Row label="맞히면 자동으로 다음 문제" hint="퀴즈와 빈칸 문제에서 정답을 고르면 1초 뒤에 넘어가요.">
            <Toggle
              on={Boolean(s.autoAdvance)}
              label="맞히면 자동으로 다음 문제"
              onClick={() => onUpdateSettings({ autoAdvance: !s.autoAdvance })}
            />
          </Row>
        </div>

        <p className="pt-5 text-[11.5px] font-semibold tracking-[0.06em] text-[var(--muted)]">기록 백업</p>
        <p className="pt-1.5 text-[11.5px] leading-relaxed text-[var(--muted)]">
          암기 기록은 이 브라우저에만 저장돼요. 휴대폰을 바꾸거나 브라우저 기록을 지우기 전에 백업해 두세요.
        </p>
        <div className="mt-3 flex gap-2.5">
          <button
            type="button"
            onClick={exportBackup}
            className="archival-btn flex-1 bg-[var(--card)] py-2.5 text-[13px] font-bold text-[var(--ink)]"
          >
            백업 내려받기
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="archival-btn flex-1 bg-[var(--card)] py-2.5 text-[13px] font-bold text-[var(--ink)]"
          >
            백업 불러오기
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onPickFile} />
        </div>

        {pendingImport && (
          <div className="mt-3 border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-3">
            <p className="text-[12.5px] font-bold text-[var(--ink)]">
              백업에 단어 {learnedCount.toLocaleString()}개의 기록이 있어요. 지금 기록을 이 백업으로 바꿀까요?
            </p>
            <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">지금 이 기기에 있는 기록은 없어집니다.</p>
            <div className="mt-2.5 flex gap-3 text-[12.5px] font-bold">
              <button type="button" onClick={() => setPendingImport(null)} className="text-[var(--muted)]">
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  onImportState(pendingImport);
                  setPendingImport(null);
                  setMessage('백업을 불러왔어요.');
                }}
                className="text-[var(--accent)] underline underline-offset-4"
              >
                불러오기
              </button>
            </div>
          </div>
        )}
        {message && <p className="mt-2.5 text-[12px] font-semibold text-[var(--olive)]">{message}</p>}

        <div className="mt-6 border-t border-[var(--line)] pt-4">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="text-[12.5px] font-medium text-[var(--muted)] underline underline-offset-4 hover:text-[var(--accent)]"
            >
              암기 기록 초기화
            </button>
          ) : (
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-bold text-[var(--accent)]">모든 기록을 지울까요?</span>
              <div className="flex gap-3 text-[12.5px] font-bold">
                <button type="button" onClick={() => setConfirmReset(false)} className="text-[var(--muted)]">
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetProgress();
                    setConfirmReset(false);
                    setMessage('기록을 모두 지웠어요.');
                  }}
                  className="text-[var(--accent)] underline underline-offset-4"
                >
                  초기화
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
