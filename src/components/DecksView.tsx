import React, { useMemo, useState } from 'react';
import { isLearned } from '../lib/fsrs';
import { ArrowRight, ChevronRight } from 'lucide-react';
import type {
  ActiveDeckSession,
  DeckNode,
  StudyMode,
  VocaIndexData,
  VocaState,
  VolumeNode,
} from '../types/voca';

/** "LC Part 1·2 1편 (개념·기초)" → "P1·2 1편", "기초 브릿지 2편 (출제 패턴)" → "기초 2편" */
function volumeSubtitle(title: string): string {
  return title
    .replace(/\s*\(.*\)\s*$/, '')
    .replace(/^기초 브릿지\s*/, '기초 ')
    .replace(/^(?:LC|RC)\s*Part\s*/, 'P')
    .trim();
}

interface DecksViewProps {
  indexData: VocaIndexData;
  state: VocaState;
  onSelectVolume: (sectionId: string, volumeCode: string) => void;
  onLaunchSession: (session: ActiveDeckSession) => void;
}

export const DecksView: React.FC<DecksViewProps> = ({
  indexData,
  state,
  onSelectVolume,
  onLaunchSession,
}) => {
  const [groupFilter, setGroupFilter] = useState<string>('all');

  const visibleVolumes = useMemo(() => {
    const groups =
      groupFilter === 'all'
        ? indexData.sections
        : indexData.sections.filter((s) => s.id === groupFilter);
    return groups.flatMap((g) =>
      g.volumes.map((v) => ({ ...v, sectionId: g.id })),
    );
  }, [indexData, groupFilter]);

  const activeVolume: (VolumeNode & { sectionId: string }) | undefined = useMemo(() => {
    for (const g of indexData.sections) {
      const found = g.volumes.find((v) => v.code === state.selectedVolumeCode);
      if (found) return { ...found, sectionId: g.id };
    }
    const first = indexData.sections[0]?.volumes[0];
    return first ? { ...first, sectionId: indexData.sections[0].id } : undefined;
  }, [indexData, state.selectedVolumeCode]);

  const countMastered = (wordIds: string[]) => {
    let m = 0;
    for (const id of wordIds) {
      if (isLearned(state.progress[id])) m += 1;
    }
    return m;
  };

  const activeVolumeAllIds = useMemo(() => {
    if (!activeVolume) return [];
    return Array.from(new Set(activeVolume.decks.flatMap((d) => d.wordIds)));
  }, [activeVolume]);

  const activeVolMastered = useMemo(
    () => countMastered(activeVolumeAllIds),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeVolumeAllIds, state.progress],
  );

  const launchDeck = (deck: DeckNode, mode: StudyMode = 'swipe') => {
    onLaunchSession({
      id: deck.id,
      title: deck.title,
      subtitle: `${deck.volumeCode} · ${deck.chapterTitle}`,
      wordIds: deck.wordIds,
      mode,
    });
  };

  return (
    <div className="pb-24">
      {/* 1) 영역 선택 — 장식 없는 타이포그래피 탭 */}
      <div className="flex items-center gap-5 border-b border-[var(--line)] px-5 pt-3">
        {[
          { id: 'all', label: '전체' },
          { id: 'foundation', label: '기초' },
          { id: 'lc', label: 'LC' },
          { id: 'rc', label: 'RC' },
        ].map((g) => {
          const active = groupFilter === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                setGroupFilter(g.id);
                if (g.id !== 'all') {
                  const sec = indexData.sections.find((s) => s.id === g.id);
                  const firstVol = sec?.volumes.find((v) => v.available);
                  if (firstVol) onSelectVolume(g.id, firstVol.code);
                }
              }}
              className={`relative pb-2.5 text-[13.5px] font-bold transition-colors ${
                active ? 'text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink-soft)]'
              }`}
            >
              {g.label}
              {active && (
                <span className="absolute right-0 bottom-0 left-0 h-[2px] bg-[var(--accent)]" />
              )}
            </button>
          );
        })}

        <span className="font-mono-num ml-auto pb-2.5 text-[11px] text-[var(--muted)]">
          {indexData.stats.uniqueWords.toLocaleString()}단어
        </span>
      </div>

      {/* 2) 15권 모노스페이스 권 선택 레일 */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-[var(--line)] px-5 py-2.5">
        {visibleVolumes.map((vol) => {
          const active = vol.code === activeVolume?.code;
          return (
            <button
              key={vol.code}
              type="button"
              onClick={() => onSelectVolume(vol.sectionId, vol.code)}
              className={`flex shrink-0 flex-col items-center px-2.5 py-1 leading-tight transition-colors ${
                active
                  ? 'bg-[var(--ink)] text-[var(--paper)]'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <span className="font-mono-num text-[12px] font-semibold tracking-tight">{vol.code}</span>
              <span className="mt-0.5 text-[9.5px] font-medium whitespace-nowrap opacity-80">
                {volumeSubtitle(vol.title)}
              </span>
            </button>
          );
        })}
      </div>

      {/* 3) 선택된 권 에디토리얼 마스트헤드 */}
      {activeVolume && (
        <div className="border-b border-[var(--line-strong)] px-5 pt-6 pb-5">
          <div className="font-mono-num flex items-center justify-between text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
            <span>
              {activeVolume.short} · {activeVolume.deckCount}개 절
            </span>
            <span>
              {activeVolMastered}/{activeVolume.uniqueWordCount}단어
            </span>
          </div>

          <h2 className="mt-2 text-[23px] font-extrabold leading-tight tracking-[-0.02em] text-[var(--ink)]">
            {activeVolume.title}
          </h2>

          {/* 핵심 액션 2줄 (절제된 링크형 — 박스 중복 없음) */}
          <div className="mt-5 flex items-center justify-between border-t border-[var(--line)] pt-3.5">
            <button
              type="button"
              onClick={() =>
                onLaunchSession({
                  id: `${activeVolume.code}-ALL`,
                  title: `${activeVolume.code} 전 범위`,
                  subtitle: activeVolume.title,
                  wordIds: activeVolumeAllIds,
                  mode: 'swipe',
                })
              }
              className="archival-btn inline-flex items-center gap-2 bg-[var(--accent)] px-3.5 py-2 text-[12.5px] font-bold text-white"
            >
              권 전체 카드 암기
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            {indexData.highFreqWordIds.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onLaunchSession({
                    id: 'high-freq',
                    title: '전 권 핵심 빈출 단어',
                    subtitle: `2권 이상 중복 출현 ${indexData.highFreqWordIds.length.toLocaleString()}단어`,
                    wordIds: indexData.highFreqWordIds.slice(0, 80),
                    mode: 'swipe',
                  })
                }
                className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[var(--ink-soft)] underline decoration-[var(--line-strong)] underline-offset-4 hover:text-[var(--accent)]"
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                빈출 TOP {indexData.highFreqWordIds.length.toLocaleString()}단어
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4) 절별 단어장 인덱스 리스트 (1px 헤어라인 구분 — 심플한 여백 리듬) */}
      {activeVolume?.available && (
        <div className="divide-y divide-[var(--line)]">
          {activeVolume.decks.map((deck) => {
            const m = countMastered(deck.wordIds);
            const allDone = m > 0 && m === deck.wordCount;
            return (
              <button
                key={deck.id}
                type="button"
                onClick={() => launchDeck(deck, 'swipe')}
                className="group flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-[var(--subtle)]/55 active:bg-[var(--subtle)]"
              >
                <span
                  className={`font-mono-num w-9 shrink-0 text-[12.5px] font-semibold ${
                    allDone ? 'text-[var(--olive)]' : 'text-[var(--accent)]'
                  }`}
                >
                  {deck.sectionCode}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-bold text-[var(--ink)]">
                    {deck.title.replace(/^\d+\.\d+\s+/, '')}
                  </p>
                  <p className="mt-0.5 truncate text-[11.5px] text-[var(--muted)]">
                    {deck.chapterTitle}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <span
                    className={`font-mono-num text-[12px] font-medium ${
                      m > 0 ? 'text-[var(--olive)]' : 'text-[var(--muted)]'
                    }`}
                  >
                    {m}/{deck.wordCount}단어
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--muted)] transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
