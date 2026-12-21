import React, { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { isLearned, isWordDue } from '../lib/fsrs';
import type { ActiveDeckSession, VocaState, WordEntry } from '../types/voca';

interface SrsHubViewProps {
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onLaunchSession: (session: ActiveDeckSession) => void;
  onOpenSettings: () => void;
}

export const SrsHubView: React.FC<SrsHubViewProps> = ({
  wordsMap,
  state,
  onLaunchSession,
  onOpenSettings,
}) => {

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
      if (isLearned(p)) mastered.push(p.wordId);
    }
    return { due, unknown, starred, mastered };
  }, [state.progress, wordsMap]);

  const rows = [
    {
      id: 'srs-due',
      code: '01',
      title: '오늘 복습',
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
        <span className="text-[11.5px] font-semibold tracking-[0.06em] text-[var(--muted)]">
          간격 반복 복습
        </span>
        <div className="mt-2 flex items-baseline justify-between">
          <h2 className="font-editorial text-[34px] font-semibold leading-none text-[var(--ink)]">
            {buckets.mastered.length}
            <span className="ml-1.5 font-sans text-[14px] font-bold text-[var(--muted)]">
              단어 외움
            </span>
          </h2>
          <span className="font-mono-num text-[12px] text-[var(--muted)]">
            {state.streak}일 연속 · 복습 {state.totalReviews}회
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

      {/* 숫자 설명 */}
      <div className="space-y-2 px-5 pt-4 text-[12px] leading-relaxed text-[var(--muted)]">
        <p>
          <b className="text-[var(--ink-soft)]">외운 단어</b>는 카드에서 &lsquo;외웠음&rsquo;을 눌렀거나
          퀴즈에서 맞힌 단어 수예요. 나중에 &lsquo;모름&rsquo;이나 &lsquo;애매&rsquo;를 누르면 다시 빠집니다.
        </p>
        <p>
          <b className="text-[var(--ink-soft)]">오늘 복습</b>은 잊어버릴 때쯤 다시 보도록 날짜가 돌아온 단어예요.
          &lsquo;외웠음&rsquo;은 3일, 7일, 14일 뒤로 점점 멀어지고, &lsquo;애매&rsquo;는 1일 뒤,
          &lsquo;모름&rsquo;은 10분 뒤에 다시 나옵니다.
        </p>
        <button
          type="button"
          onClick={onOpenSettings}
          className="pt-1 text-[12.5px] font-semibold text-[var(--ink-soft)] underline underline-offset-4 hover:text-[var(--accent)]"
        >
          발음·하루 목표·백업 설정 열기
        </button>
      </div>
    </div>
  );
};
