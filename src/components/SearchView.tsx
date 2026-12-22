import React, { useMemo, useState } from 'react';
import { Search, Volume2, X } from 'lucide-react';
import { matchesPosFilter, posLabel, type PosGroup } from '../lib/pos';
import { speakWord } from '../lib/tts';
import type { VocaState, WordEntry } from '../types/voca';
import { Example, StarButton } from './HideMaskList';
import { FreqLabel, OtherMeanings } from './OtherMeanings';
import { WordNotes } from './WordNotes';
import { Button, Chip, IconButton } from './ui';

interface SearchViewProps {
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onToggleStar: (wordId: string) => void;
}

type FilterId = 'all' | 'freq' | PosGroup;
const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'freq', label: '여러 권' },
  { id: 'n', label: '명사' },
  { id: 'v', label: '동사' },
  { id: 'adj', label: '형용사' },
  { id: 'adv', label: '부사' },
  { id: 'phr', label: '숙어' },
];
const PAGE = 60;

export const SearchView: React.FC<SearchViewProps> = ({ wordsMap, state, onToggleStar }) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  const allWords = useMemo(
    () => Object.values(wordsMap).sort((a, b) => b.freq - a.freq || a.word.localeCompare(b.word)),
    [wordsMap],
  );

  const q = query.trim().toLowerCase();
  const results = useMemo(() => {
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
        if (filter === 'freq' && w.freq < 2) return false;
        if (filter !== 'all' && filter !== 'freq' && !matchesPosFilter(w.pos, filter)) return false;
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
      .map((x) => x.w);
  }, [allWords, q, filter]);

  const say = (text: string) =>
    speakWord(text, { accent: state.settings.accent, rate: state.settings.speechRate });

  const changeQuery = (v: string) => {
    setQuery(v);
    setLimit(PAGE);
    setOpenId(null);
  };
  const changeFilter = (id: FilterId) => {
    setFilter(id);
    setLimit(PAGE);
    setOpenId(null);
  };

  return (
    <div>
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 bg-paper/95 pb-3 backdrop-blur-sm">
        <div className="relative mx-4">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-muted" />
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => changeQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            aria-label="단어 검색"
            placeholder="영어 단어나 한글 뜻"
            className="h-[3.25rem] w-full rounded-2xl border border-line bg-card pr-12 pl-12 text-base font-semibold text-ink placeholder:font-medium placeholder:text-muted focus:border-ink focus:outline-none"
          />
          {query && (
            <IconButton
              label="검색어 지우기"
              onClick={() => changeQuery('')}
              className="absolute top-1/2 right-1 -translate-y-1/2 text-muted"
            >
              <X className="h-5 w-5" />
            </IconButton>
          )}
        </div>
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto px-4" role="group" aria-label="품사">
          {FILTERS.map((f) => (
            <Chip key={f.id} active={filter === f.id} onClick={() => changeFilter(f.id)}>
              {f.label}
            </Chip>
          ))}
        </div>
      </div>

      {results.length > 0 ? (
        <div className="px-4">
          <p className="px-1 pb-2 text-[0.8125rem] font-semibold text-muted" role="status">
            {q ? `찾은 단어 ${results.length.toLocaleString()}개` : `${results.length.toLocaleString()}개, 많이 나온 순서`}
          </p>
          <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-card">
            {results.slice(0, limit).map((w) => {
              const open = openId === w.id;
              return (
                <li key={w.id} className="lazy-row">
                  <div className="flex items-center pr-1.5">
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenId(open ? null : w.id)}
                      className="min-h-[4.75rem] min-w-0 flex-1 py-3 pr-1 pl-4 text-left active:bg-subtle"
                    >
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="headword text-[1.3125rem]">{w.word}</span>
                        <span className="text-xs font-medium text-muted">{posLabel(w.pos)}</span>
                      </span>
                      <span className="mt-1 block text-[0.9375rem] leading-snug font-medium text-soft">
                        {w.meaning}
                      </span>
                    </button>
                    <IconButton label={`${w.word} 발음 듣기`} onClick={() => say(w.word)} className="text-muted">
                      <Volume2 className="h-5 w-5" />
                    </IconButton>
                    <StarButton
                      starred={Boolean(state.progress[w.id]?.starred)}
                      onClick={() => onToggleStar(w.id)}
                    />
                  </div>
                  {open && (
                    <div className="animate-fade-in space-y-3 px-4 pb-4">
                      {w.ipaUs && <p className="text-[0.8125rem] text-muted">{w.ipaUs}</p>}
                      {w.notes && <WordNotes notes={w.notes} />}
                      <Example word={w} onSpeak={say} />
                      <OtherMeanings word={w} />
                      <p className="text-xs leading-relaxed text-muted">
                        <FreqLabel freq={w.freq} className="mr-1.5" />
                        {w.sections.slice(0, 5).join(' · ')}
                        {w.sections.length > 5 ? ` 외 ${w.sections.length - 5}곳` : ''}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {results.length > limit && (
            <Button tone="plain" className="mt-4 w-full" onClick={() => setLimit((n) => n + PAGE)}>
              {Math.min(PAGE, results.length - limit)}개 더 보기
            </Button>
          )}
        </div>
      ) : (
        <div className="px-8 pt-16 text-center" role="status">
          <p className="text-xl leading-snug font-extrabold">
            {q ? `'${query.trim()}'에 맞는 단어가 없어요` : '맞는 단어가 없어요'}
          </p>
          <p className="mt-2 text-[0.9375rem] text-soft">
            {filter === 'all'
              ? '철자를 확인하거나, 한글 뜻으로 찾아 보세요.'
              : '고른 품사 안에서는 찾지 못했어요. 전체에서 다시 찾아 볼 수 있어요.'}
          </p>
          <Button
            tone="plain"
            className="mt-6"
            onClick={() => (filter === 'all' ? changeQuery('') : changeFilter('all'))}
          >
            {filter === 'all' ? '검색어 지우기' : '전체에서 찾기'}
          </Button>
        </div>
      )}
    </div>
  );
};
