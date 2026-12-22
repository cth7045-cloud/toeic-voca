import React, { useMemo } from 'react';
import { ChevronDown, ChevronRight, Star, X } from 'lucide-react';
import { isLearned, isWordDue } from '../lib/fsrs';
import { favoritesSession, REVIEW_ID, UNKNOWN_ID } from '../lib/sessions';
import type { ActiveDeckSession, VocaState, WordEntry } from '../types/voca';
import { Button } from './ui';

interface SrsHubViewProps {
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  now: number;
  streak: number;
  favoriteIds: string[];
  onLaunchSession: (session: ActiveDeckSession) => void;
  onOpenDecks: () => void;
}

const MIN = 60 * 1000;

/** 다음 복습이 언제인지: "8분 뒤", "오늘 21시", "내일", "3일 뒤" */
function whenLabel(dueAt: number, now: number): string {
  const diff = dueAt - now;
  if (diff < 60 * MIN) return `${Math.max(1, Math.ceil(diff / MIN))}분 뒤`;
  const startOfDay = (t: number) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime();
  const days = Math.round((startOfDay(dueAt) - startOfDay(now)) / (24 * 60 * MIN));
  if (days <= 0) return `오늘 ${new Date(dueAt).getHours()}시`;
  if (days === 1) return '내일';
  return `${days}일 뒤`;
}

export const SrsHubView: React.FC<SrsHubViewProps> = ({
  wordsMap,
  state,
  now: nowTick,
  streak,
  favoriteIds,
  onLaunchSession,
  onOpenDecks,
}) => {
  const buckets = useMemo(() => {
    const now = Math.max(nowTick, Date.now());
    const due: string[] = [];
    const unknown: string[] = [];
    const upcoming: number[] = [];
    let learned = 0;

    for (const p of Object.values(state.progress)) {
      if (!wordsMap[p.wordId]) continue;
      if (isWordDue(p, now)) due.push(p.wordId);
      else if (p.lastReviewedAt !== null) upcoming.push(p.dueAt);
      if (p.status === 'unknown') unknown.push(p.wordId);
      if (isLearned(p)) learned += 1;
    }

    let next: { label: string; count: number } | null = null;
    if (upcoming.length) {
      const label = whenLabel(Math.min(...upcoming), now);
      next = { label, count: upcoming.filter((t) => whenLabel(t, now) === label).length };
    }
    due.sort((a, b) => state.progress[a].dueAt - state.progress[b].dueAt);
    return { due, unknown, learned, next };
  }, [state.progress, wordsMap, nowTick]);

  const dueCount = buckets.due.length;
  const sets = [
    {
      title: '모르는 단어',
      sub: '퀴즈에서 틀렸거나 목록에서 표시한 단어',
      ids: buckets.unknown,
      icon: <X className="h-5 w-5 text-accent" strokeWidth={2.6} />,
      open: () =>
        onLaunchSession({
          id: UNKNOWN_ID,
          title: '모르는 단어',
          subtitle: '퀴즈에서 틀린 단어',
          wordIds: buckets.unknown,
          mode: 'swipe',
        }),
    },
    {
      title: '즐겨찾기',
      sub: favoriteIds.length ? '별표를 눌러 모아 둔 단어' : '카드 오른쪽 위 별표를 누르면 여기에 모여요',
      ids: favoriteIds,
      icon: <Star className="h-5 w-5 fill-current text-star" />,
      open: () => onLaunchSession(favoritesSession(favoriteIds)),
    },
  ];

  return (
    <div className="px-4">
      <section className="rounded-[20px] border border-line bg-card px-5 pt-5 pb-5">
        {dueCount > 0 ? (
          <>
            <p className="text-sm font-semibold text-muted">지금 다시 볼 단어</p>
            <p className="mt-1 text-[3.25rem] leading-none font-extrabold tracking-[-0.03em]">
              {dueCount.toLocaleString()}
              <span className="ml-1 text-xl font-bold tracking-normal">개</span>
            </p>
            <p className="mt-3 text-[0.9375rem] text-soft">
              잊어버릴 때쯤 된 단어예요. 퀴즈에서 맞히면 다음 복습이 더 멀어져요.
            </p>
            <Button
              className="mt-5 w-full"
              onClick={() =>
                onLaunchSession({
                  id: REVIEW_ID,
                  title: '오늘 복습',
                  subtitle: '다시 볼 때가 된 단어',
                  wordIds: buckets.due,
                  mode: 'quiz',
                })
              }
            >
              복습 퀴즈 시작
            </Button>
          </>
        ) : buckets.next ? (
          <>
            <p className="text-xl leading-snug font-extrabold">지금은 다시 볼 단어가 없어요</p>
            <p className="mt-1.5 text-[0.9375rem] text-soft">
              다음 복습은 <b className="text-ink">{buckets.next.label}</b>, 단어{' '}
              {buckets.next.count.toLocaleString()}개예요.
            </p>
            <Button tone="plain" className="mt-5 w-full" onClick={onOpenDecks}>
              새 단어 외우러 가기
            </Button>
          </>
        ) : (
          <>
            <p className="text-xl leading-snug font-extrabold">아직 외운 단어가 없어요</p>
            <p className="mt-1.5 text-[0.9375rem] text-soft">
              카드로 외우고 퀴즈를 풀면, 잊어버릴 때쯤 여기로 다시 모아 드려요.
            </p>
            <Button className="mt-5 w-full" onClick={onOpenDecks}>
              첫 단어장 고르기
            </Button>
          </>
        )}
      </section>

      <section className="mt-4 divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-card">
        {sets.map((r) => (
          <button
            key={r.title}
            type="button"
            disabled={r.ids.length === 0}
            onClick={r.open}
            className="flex min-h-[4.5rem] w-full items-center gap-3 px-5 py-3.5 text-left transition-colors enabled:active:bg-subtle"
          >
            <span className={r.ids.length ? '' : 'opacity-40'}>{r.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-bold">{r.title}</span>
              <span className="mt-0.5 block text-[0.8125rem] text-muted">{r.sub}</span>
            </span>
            <span className={`text-lg font-bold ${r.ids.length ? '' : 'text-muted'}`}>
              {r.ids.length.toLocaleString()}
              <span className="ml-0.5 text-sm font-semibold">개</span>
            </span>
            {r.ids.length > 0 && <ChevronRight className="h-5 w-5 shrink-0 text-muted" />}
          </button>
        ))}
      </section>

      <dl className="mt-4 grid grid-cols-3 divide-x divide-line rounded-[20px] border border-line bg-card py-4 text-center">
        {(
          [
            ['외운 단어', `${buckets.learned.toLocaleString()}개`],
            ['이어서 공부', `${streak}일`],
            ['답한 횟수', `${state.totalReviews.toLocaleString()}번`],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse justify-end gap-0.5 px-2">
            <dt className="text-xs leading-snug font-medium text-muted">{label}</dt>
            <dd className="text-lg font-extrabold">{value}</dd>
          </div>
        ))}
      </dl>

      <details className="group mt-4 rounded-[20px] border border-line bg-card">
        <summary className="flex min-h-[3.25rem] cursor-pointer list-none items-center justify-between px-5 text-[0.9375rem] font-bold [&::-webkit-details-marker]:hidden">
          복습은 이렇게 돌아가요
          <ChevronDown className="h-5 w-5 text-muted transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-2.5 px-5 pb-5 text-sm leading-relaxed text-soft">
          <p>
            퀴즈·빈칸·짝맞추기에서 <b className="text-green">맞히면</b> 외운 단어가 되고, 3일, 7일, 14일 뒤로
            점점 멀리 다시 나와요. 하루에 여러 번 맞혀도 한 번만 멀어집니다.
          </p>
          <p>
            <b className="text-accent">틀리면</b> 모르는 단어가 되고, 10분 뒤부터 복습에 다시 나와요.
          </p>
          <p>
            카드에서 뜻을 본 단어는 ‘오늘 공부한 단어’에만 세요. 이미 아는 단어는 목록에서 체크를 눌러 바로 외운 단어로
            표시할 수 있어요.
          </p>
        </div>
      </details>
    </div>
  );
};
