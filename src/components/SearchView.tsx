import React, { useMemo, useState } from 'react';
import { Search, Star, Volume2, X } from 'lucide-react';
import { WordNotes } from './WordNotes';
import { FreqBadge, OtherMeanings } from './OtherMeanings';
import { speakWord } from '../lib/tts';
import type { VocaState, WordEntry } from '../types/voca';

interface SearchViewProps {
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onToggleStar: (wordId: string) => void;
}

const POS_FILTERS = [
  { id: 'ALL', label: '전체' },
  { id: 'freq', label: '빈출 2권+' },
  { id: 'n.', label: '명사' },
  { id: 'v.', label: '동사' },
  { id: 'adj.', label: '형용사' },
  { id: 'adv.', label: '부사' },
  { id: 'phr.', label: '숙어' },
];

export const SearchView: React.FC<SearchViewProps> = ({ wordsMap, state, onToggleStar }) => {
  const [query, setQuery] = useState('');
  const [posFilter, setPosFilter] = useState('ALL');

  const allWords = useMemo(
    () =>
      Object.values(wordsMap).sort(
        (a, b) => b.freq - a.freq || a.word.localeCompare(b.word),
      ),
    [wordsMap],
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    // 검색어와 똑같은 단어 → 검색어로 시작하는 단어 → 나머지 순서로 보여 줌
    const rank = (w: WordEntry): number => {
      if (!q) return 0;
      const word = w.word.toLowerCase();
      if (word === q) return 0;
      if (word.startsWith(q)) return 1;
      if (word.split(/[\s/-]+/).some((part) => part.startsWith(q))) return 2;
      if (word.includes(q)) return 3;
      return 4;
    };
    return allWords
      .filter((w) => {
        if (posFilter === 'freq' && w.freq < 2) return false;
        if (posFilter !== 'ALL' && posFilter !== 'freq' && !w.pos.toLowerCase().includes(posFilter)) {
          return false;
        }
        if (!q) return true;
        return (
          w.word.toLowerCase().includes(q) ||
          w.meaning.toLowerCase().includes(q) ||
          w.notes.toLowerCase().includes(q) ||
          w.volumes.some((v) => v.toLowerCase() === q)
        );
      })
      .map((w, i) => ({ w, i, r: rank(w) }))
      .sort((a, b) => a.r - b.r || a.i - b.i)
      .map((x) => x.w)
      .slice(0, 80);
  }, [allWords, query, posFilter]);

  return (
    <div className="pb-24">
      {/* 하단 1px 밑줄 검색창 */}
      <div className="border-b border-[var(--line-strong)] px-5 pt-4 pb-3">
        <div className="relative flex items-center">
          <Search className="h-4 w-4 shrink-0 text-[var(--muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`15권 ${allWords.length.toLocaleString()}단어 색인 검색 (영단어 · 뜻 · V31)`}
            className="w-full bg-transparent py-1 pr-7 pl-2.5 text-[14.5px] font-semibold text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="검색어 지우기"
              className="absolute right-0 text-[var(--muted)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* 품사·빈출 타이포 필터 */}
      <div className="no-scrollbar flex items-center gap-4 overflow-x-auto border-b border-[var(--line)] px-5 py-2.5 text-[12px]">
        {POS_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setPosFilter(f.id)}
            className={`shrink-0 font-bold ${
              posFilter === f.id
                ? 'text-[var(--accent)] underline underline-offset-4'
                : 'text-[var(--muted)]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* 1px 헤어라인 사전 리스트 */}
      <div className="divide-y divide-[var(--line)]">
        {results.map((w) => {
          const isStarred = Boolean(state.progress[w.id]?.starred);
          return (
            <div key={w.id} className="px-5 py-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-editorial text-[22px] font-semibold leading-none text-[var(--ink)]">
                      {w.word}
                    </span>
                    <span className="font-mono-num text-[11px] text-[var(--muted)]">{w.pos}</span>
                    {w.freq >= 2 && <FreqBadge freq={w.freq} className="text-[10.5px]" />}
                  </div>
                  <p className="mt-1.5 text-[14px] font-bold text-[var(--ink-soft)]">{w.meaning}</p>
                  <OtherMeanings word={w} className="mt-1" />
                  {w.notes && (
                    <div className="mt-1.5">
                      <WordNotes notes={w.notes} compact />
                    </div>
                  )}
                  <p className="font-mono-num mt-1.5 text-[10.5px] text-[var(--muted)]">
                    {w.sections.slice(0, 5).join(' · ')}
                    {w.sections.length > 5 ? ` +${w.sections.length - 5}` : ''}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    aria-label={`${w.word} 발음`}
                    onClick={() =>
                      speakWord(w.word, {
                        accent: state.settings.accent,
                        rate: state.settings.speechRate,
                      })
                    }
                    className="text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="별표"
                    onClick={() => onToggleStar(w.id)}
                    style={{ color: isStarred ? 'var(--amber)' : 'var(--muted)' }}
                  >
                    <Star className={`h-4 w-4 ${isStarred ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
