import React, { useMemo, useState } from 'react';
import { isLearned } from '../lib/fsrs';
import { Check, Star, Volume2, X } from 'lucide-react';
import { StudyHeader } from './StudyHeader';
import { WordNotes } from './WordNotes';
import { speakWord } from '../lib/tts';
import type {
  ActiveDeckSession,
  StudyMode,
  VocaState,
  WordEntry,
  WordProgress,
} from '../types/voca';

interface HideMaskListProps {
  session: ActiveDeckSession;
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onSwitchMode: (mode: StudyMode, filteredIds?: string[]) => void;
  onSetStatus: (wordId: string, status: WordProgress['status']) => void;
  onToggleStar: (wordId: string) => void;
  onClose: () => void;
}

type MaskMode = 'none' | 'meaning' | 'word';

export const HideMaskList: React.FC<HideMaskListProps> = ({
  session,
  wordsMap,
  state,
  onSwitchMode,
  onSetStatus,
  onToggleStar,
  onClose,
}) => {
  const [maskMode, setMaskMode] = useState<MaskMode>('none');
  const [onlyUnmemorized, setOnlyUnmemorized] = useState(false);
  const [peekIds, setPeekIds] = useState<Record<string, boolean>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const words = useMemo(
    () => session.wordIds.map((id) => wordsMap[id]).filter((w): w is WordEntry => Boolean(w)),
    [session.wordIds, wordsMap],
  );

  const visibleWords = useMemo(() => {
    if (!onlyUnmemorized) return words;
    return words.filter((w) => !isLearned(state.progress[w.id]));
  }, [words, onlyUnmemorized, state.progress]);

  const unmemorizedCount = useMemo(
    () => words.filter((w) => !isLearned(state.progress[w.id])).length,
    [words, state.progress],
  );

  return (
    <div className="fixed inset-0 z-50 mx-auto flex max-w-[440px] flex-col border-x border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]">
      <StudyHeader
        session={session}
        rightText={`${visibleWords.length}단어`}
        onSwitchMode={(m) => onSwitchMode(m)}
        onClose={onClose}
      />

      {/* 초심플 1줄 가림막 컨트롤 바 */}
      <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--subtle)]/55 px-4 py-2 text-[12px]">
        <div className="flex items-center gap-3">
          {(
            [
              ['none', '전체'],
              ['meaning', '뜻 가림'],
              ['word', '단어 가림'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setMaskMode(k);
                setPeekIds({});
              }}
              className={`font-bold transition-colors ${
                maskMode === k
                  ? 'text-[var(--accent)] underline underline-offset-4'
                  : 'text-[var(--muted)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setOnlyUnmemorized((v) => !v)}
          className={`font-mono-num text-[11.5px] font-semibold ${
            onlyUnmemorized ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
          }`}
        >
          미암기 {unmemorizedCount}단어
        </button>
      </div>

      {/* 1px 헤어라인 단어 색인 리스트 */}
      <div className="flex-1 divide-y divide-[var(--line)] overflow-y-auto pb-12">
        {visibleWords.map((w, idx) => {
          const prog = state.progress[w.id];
          const isMastered = isLearned(prog);
          const isUnknown = prog?.status === 'unknown';
          const isStarred = Boolean(prog?.starred);
          const peeked = Boolean(peekIds[w.id]);
          const expanded = expandedId === w.id;

          const hideWord = maskMode === 'word' && !peeked;
          const hideMeaning = maskMode === 'meaning' && !peeked;

          return (
            <div
              key={w.id}
              className="px-5 py-3.5 transition-colors"
              style={{
                backgroundColor: isMastered
                  ? 'var(--olive-soft)'
                  : isUnknown
                    ? 'var(--accent-soft)'
                    : 'transparent',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                {/* 단어 + 뜻 */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono-num text-[10.5px] text-[var(--muted)]">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        maskMode === 'word'
                          ? setPeekIds((p) => ({ ...p, [w.id]: !p[w.id] }))
                          : setExpandedId(expanded ? null : w.id)
                      }
                      className={`voca-mask font-editorial text-left text-[21px] font-semibold leading-none tracking-[-0.01em] text-[var(--ink)] ${
                        hideWord ? 'voca-mask-hidden px-1' : ''
                      }`}
                    >
                      {w.word}
                    </button>
                    <span className="font-mono-num text-[10.5px] text-[var(--muted)]">{w.pos}</span>
                    {w.freq >= 3 && (
                      <span className="font-mono-num text-[10px] font-semibold text-[var(--accent)]">
                        ×{w.freq}
                      </span>
                    )}
                  </div>

                  <div className="mt-1.5 flex items-baseline gap-2 pl-5">
                    <button
                      type="button"
                      onClick={() =>
                        maskMode === 'meaning'
                          ? setPeekIds((p) => ({ ...p, [w.id]: !p[w.id] }))
                          : setExpandedId(expanded ? null : w.id)
                      }
                      className={`voca-mask text-left text-[13.5px] font-semibold text-[var(--ink-soft)] ${
                        hideMeaning ? 'voca-mask-hidden min-w-[104px] px-1' : ''
                      }`}
                    >
                      {w.meaning}
                    </button>
                  </div>
                </div>

                {/* 미니멀 아이콘 액션 (배경 박스 없이 깔끔하게) */}
                <div className="flex shrink-0 items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    aria-label={`${w.word} 발음 듣기`}
                    onClick={() =>
                      speakWord(w.word, {
                        accent: state.settings.accent,
                        rate: state.settings.speechRate,
                      })
                    }
                    className="p-1 text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="암기 완료"
                    onClick={() => onSetStatus(w.id, isMastered ? 'learning' : 'mastered')}
                    className="p-1 transition-colors"
                    style={{ color: isMastered ? 'var(--olive)' : 'var(--muted)' }}
                  >
                    <Check className="h-4 w-4 stroke-[2.2]" />
                  </button>
                  <button
                    type="button"
                    aria-label="모름 표시"
                    onClick={() => onSetStatus(w.id, isUnknown ? 'learning' : 'unknown')}
                    className="p-1 transition-colors"
                    style={{ color: isUnknown ? 'var(--accent)' : 'var(--muted)' }}
                  >
                    <X className="h-4 w-4 stroke-[2.2]" />
                  </button>
                  <button
                    type="button"
                    aria-label="별표"
                    onClick={() => onToggleStar(w.id)}
                    className="p-1 transition-colors"
                    style={{ color: isStarred ? 'var(--amber)' : 'var(--muted)' }}
                  >
                    <Star className={`h-3.5 w-3.5 ${isStarred ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>

              {/* 단어 탭 시 펼쳐지는 아카이브 상세 (IPA · 연어 · 예문) */}
              {expanded && (
                <div className="animate-fade-up mt-3 ml-5 space-y-1.5 border-l-2 border-[var(--line-strong)] pl-3 text-[12.5px]">
                  {(w.ipaUs || w.ipaUk) && (
                    <p className="font-mono-num text-[11px] text-[var(--muted)]">
                      {w.ipaUs} {w.ipaUk ? `/ UK ${w.ipaUk}` : ''}
                    </p>
                  )}
                  {w.notes && <WordNotes notes={w.notes} compact />}
                  {w.example && (
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          speakWord(w.example, {
                            accent: state.settings.accent,
                            rate: state.settings.speechRate,
                          })
                        }
                        className="font-editorial block text-left text-[14.5px] italic text-[var(--ink)] hover:text-[var(--accent)] focus:outline-none focus-visible:underline"
                      >
                        “{w.example}”
                      </button>
                      {w.exampleKo && (
                        <p className="mt-0.5 text-[12px] text-[var(--muted)]">{w.exampleKo}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {visibleWords.length === 0 && (
          <div className="px-6 py-20 text-center">
            <p className="font-editorial text-[22px] text-[var(--ink)]">All memorized.</p>
            <p className="mt-1 text-[13px] text-[var(--muted)]">이 절의 모든 단어를 외웠습니다.</p>
            <button
              type="button"
              onClick={() => setOnlyUnmemorized(false)}
              className="mt-4 text-[13px] font-bold text-[var(--accent)] underline underline-offset-4"
            >
              전체 목록 보기
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
