import React, { useMemo, useState } from 'react';
import { ArrowRight, Volume2 } from 'lucide-react';
import { isWordDue } from '../lib/fsrs';
import { ACCENT_META, speakWord } from '../lib/tts';
import type {
  AccentCode,
  ActiveDeckSession,
  VocaSettings,
  VocaState,
  WordEntry,
} from '../types/voca';

interface SrsHubViewProps {
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onLaunchSession: (session: ActiveDeckSession) => void;
  onUpdateSettings: (patch: Partial<VocaSettings>) => void;
  onResetProgress: () => void;
}

export const SrsHubView: React.FC<SrsHubViewProps> = ({
  wordsMap,
  state,
  onLaunchSession,
  onUpdateSettings,
  onResetProgress,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const buckets = useMemo(() => {
    const now = Date.now();
    const due: string[] = [];
    const unknown: string[] = [];
    const starred: string[] = [];
    const mastered: string[] = [];

    for (const p of Object.values(state.progress)) {
      if (!wordsMap[p.wordId]) continue;
      if (isWordDue(p, now)) due.push(p.wordId);
      if (p.status === 'unknown') unknown.push(p.wordId);
      if (p.starred) starred.push(p.wordId);
      if (p.status === 'mastered') mastered.push(p.wordId);
    }
    return { due, unknown, starred, mastered };
  }, [state.progress, wordsMap]);

  const rows = [
    {
      id: 'srs-due',
      code: '01',
      title: '오늘 FSRS 복습',
      sub: '망각 직전 우선 출제',
      ids: buckets.due,
      accent: 'var(--accent)',
    },
    {
      id: 'srs-unk',
      code: '02',
      title: '모르는 단어 집중',
      sub: '오답·미암기 반복 회독',
      ids: buckets.unknown,
      accent: 'var(--accent)',
    },
    {
      id: 'srs-star',
      code: '03',
      title: '별표 단어장',
      sub: '직접 체크한 핵심 어휘',
      ids: buckets.starred,
      accent: 'var(--amber)',
    },
  ];

  return (
    <div className="pb-24">
      {/* 상단 숫자 마스트헤드 */}
      <div className="border-b border-[var(--line-strong)] px-5 pt-6 pb-5">
        <span className="font-mono-num text-[11px] tracking-[0.12em] text-[var(--muted)]">
          FSRS SPACED REPETITION
        </span>
        <div className="mt-2 flex items-baseline justify-between">
          <h2 className="font-editorial text-[34px] font-semibold leading-none text-[var(--ink)]">
            {buckets.mastered.length}
            <span className="ml-1.5 font-sans text-[14px] font-bold text-[var(--muted)]">
              단어 완벽 암기
            </span>
          </h2>
          <span className="font-mono-num text-[12px] text-[var(--muted)]">
            STREAK {state.streak}D · {state.totalReviews}회
          </span>
        </div>
      </div>

      {/* 3개 복습 큐 — 1px 헤어라인 행 */}
      <div className="divide-y divide-[var(--line)] border-b border-[var(--line-strong)]">
        {rows.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-3 px-5 py-4">
            <div className="flex items-baseline gap-3.5">
              <span className="font-mono-num text-[11.5px] text-[var(--muted)]">{r.code}</span>
              <div>
                <p className="text-[15.5px] font-bold text-[var(--ink)]">{r.title}</p>
                <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">{r.sub}</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span
                className="font-mono-num text-[17px] font-semibold"
                style={{ color: r.ids.length > 0 ? r.accent : 'var(--muted)' }}
              >
                {r.ids.length}
                <span className="ml-0.5 font-sans text-[11.5px] font-medium">단어</span>
              </span>
              <button
                type="button"
                disabled={r.ids.length === 0}
                onClick={() =>
                  onLaunchSession({
                    id: r.id,
                    title: r.title,
                    subtitle: r.sub,
                    wordIds: r.ids,
                    mode: 'swipe',
                  })
                }
                aria-label={`${r.title} 시작`}
                className="archival-btn flex h-8 w-8 items-center justify-center bg-[var(--card)] text-[var(--ink)] disabled:opacity-30"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* 미니멀 음성 & 목표 설정 리스트 */}
      <div className="divide-y divide-[var(--line)] px-5 pt-4">
        <div className="flex items-center justify-between py-3.5">
          <span className="text-[13.5px] font-bold text-[var(--ink)]">발음 억양</span>
          <div className="flex items-center gap-3">
            {(['US', 'UK', 'AU'] as AccentCode[]).map((ac) => (
              <button
                key={ac}
                type="button"
                onClick={() => onUpdateSettings({ accent: ac })}
                className={`font-mono-num text-[12.5px] font-semibold ${
                  state.settings.accent === ac
                    ? 'text-[var(--accent)] underline underline-offset-4'
                    : 'text-[var(--muted)]'
                }`}
              >
                {ac} {ACCENT_META[ac].ko}
              </button>
            ))}
            <button
              type="button"
              aria-label="발음 테스트"
              onClick={() =>
                speakWord('schedule, invoice, itinerary, postpone', {
                  accent: state.settings.accent,
                  rate: state.settings.speechRate,
                })
              }
              className="text-[var(--ink)] hover:text-[var(--accent)]"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between py-3.5">
          <span className="text-[13.5px] font-bold text-[var(--ink)]">재생 속도</span>
          <div className="font-mono-num flex gap-3.5 text-[12.5px]">
            {[0.85, 1.0, 1.15].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onUpdateSettings({ speechRate: r })}
                className={`font-semibold ${
                  state.settings.speechRate === r
                    ? 'text-[var(--accent)] underline underline-offset-4'
                    : 'text-[var(--muted)]'
                }`}
              >
                {r}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between py-3.5">
          <span className="text-[13.5px] font-bold text-[var(--ink)]">일일 목표</span>
          <div className="font-mono-num flex gap-3.5 text-[12.5px]">
            {[30, 50, 100].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => onUpdateSettings({ dailyGoalWords: g })}
                className={`font-semibold ${
                  state.settings.dailyGoalWords === g
                    ? 'text-[var(--accent)] underline underline-offset-4'
                    : 'text-[var(--muted)]'
                }`}
              >
                {g}단어
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between py-3.5">
          <span className="text-[13.5px] font-bold text-[var(--ink)]">카드 자동 발음</span>
          <button
            type="button"
            onClick={() => onUpdateSettings({ autoSpeak: !state.settings.autoSpeak })}
            className="font-mono-num text-[12.5px] font-semibold"
            style={{ color: state.settings.autoSpeak ? 'var(--accent)' : 'var(--muted)' }}
          >
            {state.settings.autoSpeak ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="py-4">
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
              <span className="text-[12.5px] font-bold text-[var(--accent)]">
                모든 기록을 지울까요?
              </span>
              <div className="flex gap-3 text-[12.5px] font-bold">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-[var(--muted)]"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetProgress();
                    setConfirmReset(false);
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
