import React, { useMemo } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { isLearned, isWordDue } from '../lib/fsrs';
import type { ActiveDeckSession, VocaState, WordEntry } from '../types/voca';
import { Button } from './ui';

interface SrsHubViewProps {
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  now: number;
  streak: number;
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
  onLaunchSession,
  onOpenDecks,
}) => {
  const buckets = useMemo(() => {
    const now = Math.max(nowTick, Date.now());
    const due: string[] = [];
    const unknown: string[] = [];
    const starred: string[] = [];
    const upcoming: number[] = [];
    let learned = 0;

    for (const p of Object.values(state.progress)) {
      if (!wordsMap[p.wordId]) continue;
      if (isWordDue(p, now)) due.push(p.wordId);
      else if (p.lastReviewedAt !== null) upcoming.push(p.dueAt);
      if (p.status === 'unknown') unknown.push(p.wordId);
      if (p.starred) starred.push(p.wordId);
      if (isLearned(p)) learned += 1;
    }

    let next: { label: string; count: number } | null = null;
    if (upcoming.length) {
      const label = whenLabel(Math.min(...upcoming), now);
      next = { label, count: upcoming.filter((t) => whenLabel(t, now) === label).length };
    }
    return { due, unknown, starred, learned, next };
  }, [state.progress, wordsMap, nowTick]);

  const start = (id: string, title: string, subtitle: string, wordIds: string[]) =>
    onLaunchSession({ id, title, subtitle, wordIds, mode: 'swipe' });

  const dueCount = buckets.due.length;
  const sets = [
    {
      id: 'srs-unk',
      title: '모르는 단어',
      sub: '모름을 눌렀거나 퀴즈에서 틀린 단어',
      ids: buckets.unknown,
      color: 'text-accent',
    },
    {
      id: 'srs-star',
      title: '별표한 단어',
      sub: '직접 별표를 찍어 둔 단어',
      ids: buckets.starred,
      color: 'text-amber',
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
              잊어버릴 때쯤 된 단어예요. 지금 한 번 더 보면 오래 남아요.
            </p>
            <Button
              className="mt-5 w-full"
              onClick={() => start('srs-due', '오늘 복습', '다시 볼 때가 된 단어', buckets.due)}
            >
              복습 시작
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
              카드를 넘기며 모름·애매·외웠음을 누르면, 잊어버릴 때쯤 여기로 다시 모아 드려요.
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
            key={r.id}
            type="button"
            disabled={r.ids.length === 0}
            onClick={() => start(r.id, r.title, r.sub, r.ids)}
            className="flex min-h-[4.5rem] w-full items-center gap-3 px-5 py-3.5 text-left transition-colors enabled:active:bg-subtle"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-base font-bold">{r.title}</span>
              <span className="mt-0.5 block text-[0.8125rem] text-muted">{r.sub}</span>
            </span>
            <span className={`text-lg font-bold ${r.ids.length ? r.color : 'text-muted'}`}>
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
            <b className="text-green">외웠음</b>을 누르면 3일, 7일, 14일 뒤로 점점 멀어져요. 하루에
            여러 번 눌러도 한 번만 멀어집니다.
          </p>
          <p>
            <b className="text-amber">애매</b>는 처음에는 하루 뒤에, 그다음부터는 간격을 조금만 늘려서 나와요.{' '}
            <b className="text-accent">모름</b>은 10분 뒤에 다시 나와요.
          </p>
          <p>
            외운 단어 수는 카드에서 외웠음을 눌렀거나 퀴즈에서 맞힌 단어예요. 나중에 모름이나 애매를
            누르면 다시 빠집니다.
          </p>
        </div>
      </details>
    </div>
  );
};
