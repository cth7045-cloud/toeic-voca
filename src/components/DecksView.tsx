import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Layers, Star } from 'lucide-react';
import { isLearned } from '../lib/fsrs';
import {
  deckSession,
  favoritesSession,
  highFreqSession,
  volumeSession,
  volumeWordIds,
} from '../lib/sessions';
import type {
  ActiveDeckSession,
  DeckNode,
  VocaIndexData,
  VocaState,
  VolumeNode,
} from '../types/voca';
import { Button, ProgressBar, Segmented } from './ui';

/** "LC Part 1·2 1편 (개념·기초)" → "P1·2 1편", "기초 브릿지 2편 (출제 패턴)" → "기초 2편" */
function volumeShortName(title: string): string {
  return title
    .replace(/\s*\(.*\)\s*$/, '')
    .replace(/^기초 브릿지\s*/, '기초 ')
    .replace(/^(LC|RC)\s*Part\s*/, '$1 ')
    .trim();
}

const GROUPS = [
  ['all', '전체'],
  ['foundation', '기초'],
  ['lc', 'LC'],
  ['rc', 'RC'],
] as const;
type GroupId = (typeof GROUPS)[number][0];

interface DecksViewProps {
  indexData: VocaIndexData;
  state: VocaState;
  daily: { today: number; streak: number };
  dueCount: number;
  favoriteIds: string[];
  onSelectVolume: (sectionId: string, volumeCode: string) => void;
  onLaunchSession: (session: ActiveDeckSession) => void;
  onOpenReview: () => void;
}

export const DecksView: React.FC<DecksViewProps> = ({
  indexData,
  state,
  daily,
  dueCount,
  favoriteIds,
  onSelectVolume,
  onLaunchSession,
  onOpenReview,
}) => {
  const [groupFilter, setGroupFilter] = useState<GroupId>('all');
  const activeChipRef = useRef<HTMLButtonElement | null>(null);

  const allVolumes = useMemo(
    () => indexData.sections.flatMap((g) => g.volumes.map((v) => ({ ...v, sectionId: g.id }))),
    [indexData],
  );
  const visibleVolumes =
    groupFilter === 'all' ? allVolumes : allVolumes.filter((v) => v.sectionId === groupFilter);
  const activeVolume: VolumeNode | undefined =
    allVolumes.find((v) => v.code === state.selectedVolumeCode) ?? allVolumes[0];

  const learned = useMemo(() => {
    const count = (ids: string[]) =>
      ids.reduce((n, id) => (isLearned(state.progress[id]) ? n + 1 : n), 0);
    const byDeck = new Map<string, number>();
    const byVolume = new Map<string, number>();
    for (const v of allVolumes) {
      byVolume.set(v.code, count(volumeWordIds(v)));
      for (const d of v.decks) byDeck.set(d.id, count(d.wordIds));
    }
    return { byDeck, byVolume };
  }, [allVolumes, state.progress]);

  const chapters = useMemo(() => {
    const out: { title: string; decks: DeckNode[] }[] = [];
    for (const deck of activeVolume?.decks ?? []) {
      const last = out[out.length - 1];
      if (last && last.title === deck.chapterTitle) last.decks.push(deck);
      else out.push({ title: deck.chapterTitle, decks: [deck] });
    }
    return out;
  }, [activeVolume]);

  // 고른 권이 가로 목록 밖에 있으면 보이는 곳으로 옮긴다
  useEffect(() => {
    const chip = activeChipRef.current;
    const rail = chip?.parentElement;
    if (!chip || !rail) return;
    rail.scrollLeft = chip.offsetLeft - rail.clientWidth / 2 + chip.offsetWidth / 2;
  }, [activeVolume?.code, groupFilter]);

  const goal = state.settings.dailyGoalWords;
  const volLearned = activeVolume ? learned.byVolume.get(activeVolume.code) ?? 0 : 0;

  return (
    <div>
      {/* 오늘 */}
      <section aria-label="오늘 학습" className="mx-4 overflow-hidden rounded-[20px] border border-line bg-card">
        <div className="px-5 pt-4 pb-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold text-muted">오늘 공부한 단어</p>
            {daily.streak > 0 && (
              <p className="text-sm font-semibold text-soft">{daily.streak}일째 이어서</p>
            )}
          </div>
          <p className="mt-0.5 text-[1.75rem] leading-tight font-extrabold">
            {daily.today}
            <span className="ml-1 text-base font-semibold text-muted">/ {goal}개</span>
          </p>
          <ProgressBar
            value={daily.today}
            max={goal}
            label="오늘 목표"
            className="mt-2.5 h-2"
          />
        </div>
        {dueCount > 0 && (
          <button
            type="button"
            onClick={onOpenReview}
            className="flex min-h-[3.25rem] w-full items-center justify-between gap-3 border-t border-line px-5 text-left active:bg-subtle"
          >
            <span className="text-[0.9375rem] font-bold">
              다시 볼 때가 된 단어 {dueCount.toLocaleString()}개
            </span>
            <ChevronRight className="h-5 w-5 text-muted" />
          </button>
        )}
        {favoriteIds.length > 0 && (
          <button
            type="button"
            onClick={() => onLaunchSession(favoritesSession(favoriteIds))}
            className="flex min-h-[3.25rem] w-full items-center justify-between gap-3 border-t border-line px-5 text-left active:bg-subtle"
          >
            <span className="flex items-center gap-2 text-[0.9375rem] font-bold">
              <Star className="h-[1.125rem] w-[1.125rem] fill-current text-star" />
              <span className="whitespace-nowrap">즐겨찾기 {favoriteIds.length.toLocaleString()}개</span>
            </span>
            <ChevronRight className="h-5 w-5 text-muted" />
          </button>
        )}
        {indexData.highFreqWordIds.length > 0 && (
          <button
            type="button"
            onClick={() => onLaunchSession(highFreqSession(indexData, state.progress))}
            className="flex min-h-[3.25rem] w-full items-center justify-between gap-3 border-t border-line px-5 text-left active:bg-subtle"
          >
            <span className="text-[0.9375rem] font-bold">
              여러 권에 나온 단어{' '}
              <span className="font-semibold text-muted">
                {indexData.highFreqWordIds.length.toLocaleString()}개
              </span>
            </span>
            <ChevronRight className="h-5 w-5 text-muted" />
          </button>
        )}
      </section>

      {/* 권 고르기 */}
      <div className="mt-7 px-4">
        <Segmented label="영역" options={GROUPS} value={groupFilter} onChange={(id) => {
          setGroupFilter(id);
          if (id === 'all') return;
          const first = allVolumes.find((v) => v.sectionId === id && v.available);
          if (first && !allVolumes.some((v) => v.sectionId === id && v.code === activeVolume?.code)) {
            onSelectVolume(id, first.code);
          }
        }} />
      </div>
      <div className="no-scrollbar relative mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {visibleVolumes.map((vol) => {
          const active = vol.code === activeVolume?.code;
          const m = learned.byVolume.get(vol.code) ?? 0;
          return (
            <button
              key={vol.code}
              ref={active ? activeChipRef : undefined}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectVolume(vol.sectionId, vol.code)}
              className={`flex h-14 shrink-0 flex-col items-start justify-center rounded-2xl border px-3.5 text-left transition-colors ${
                active ? 'border-primary bg-primary text-on-primary' : 'border-line bg-card active:bg-subtle'
              }`}
            >
              <span className="text-sm font-bold whitespace-nowrap">{volumeShortName(vol.title)}</span>
              <span className={`text-xs font-medium ${active ? 'opacity-80' : 'text-muted'}`}>
                {vol.code}
                {m > 0 && ` · ${Math.max(1, Math.floor((m / vol.uniqueWordCount) * 100))}%`}
              </span>
            </button>
          );
        })}
      </div>

      {/* 고른 권 */}
      {activeVolume && (
        <section className="px-5 pt-6">
          <p className="text-sm font-semibold text-muted">{activeVolume.short}</p>
          <h2 className="mt-1 text-[1.5rem] leading-snug font-extrabold tracking-[-0.02em]">
            {activeVolume.title}
          </h2>
          <div className="mt-3 flex items-baseline justify-between text-sm font-semibold">
            <span className="text-green">
              외운 단어 {volLearned}
              <span className="text-muted"> / {activeVolume.uniqueWordCount}</span>
            </span>
            <span className="text-muted">{activeVolume.deckCount}개 절</span>
          </div>
          <ProgressBar
            value={volLearned}
            max={activeVolume.uniqueWordCount}
            label={`${activeVolume.short} 외운 단어`}
            className="mt-2 h-2"
          />
          <Button className="mt-5 w-full" onClick={() => onLaunchSession(volumeSession(activeVolume))}>
            <Layers className="h-5 w-5" />이 권 전체 카드로 외우기
          </Button>
        </section>
      )}

      {/* 절 목록 */}
      {activeVolume?.available &&
        chapters.map((ch) => (
          <section key={ch.title} className="mt-8 px-4">
            <h3 className="px-1 text-[0.9375rem] leading-snug font-bold text-soft">{ch.title}</h3>
            <div className="mt-2.5 divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-card">
              {ch.decks.map((deck) => (
                <DeckRow
                  key={deck.id}
                  deck={deck}
                  learned={learned.byDeck.get(deck.id) ?? 0}
                  onOpen={() => onLaunchSession(deckSession(deck))}
                />
              ))}
            </div>
          </section>
        ))}
    </div>
  );
};

const RowCount: React.FC<{ learned: number; total: number }> = ({ learned, total }) => (
  <span className="w-[4.25rem] shrink-0 text-right">
    <span className="block text-sm font-semibold text-muted">
      <span className={learned > 0 ? 'text-green' : ''}>{learned.toLocaleString()}</span>/
      {total.toLocaleString()}
    </span>
    <ProgressBar value={learned} max={total} className="mt-1.5 ml-auto h-1 w-12" />
  </span>
);

const DeckRow: React.FC<{ deck: DeckNode; learned: number; onOpen: () => void }> = ({
  deck,
  learned,
  onOpen,
}) => (
  <button
    type="button"
    onClick={onOpen}
    aria-label={`${deck.title}, ${deck.wordCount}단어 중 ${learned}개 외움`}
    className="flex min-h-[4rem] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors active:bg-subtle"
  >
    <span className="w-7 shrink-0 text-[0.9375rem] font-bold text-muted">{deck.sectionCode}</span>
    <span className="min-w-0 flex-1 text-base leading-snug font-semibold">
      {deck.title.replace(/^\d+\.\d+\s+/, '')}
    </span>
    <RowCount learned={learned} total={deck.wordCount} />
  </button>
);
