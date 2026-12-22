import React, { useMemo, useState } from 'react';
import { Check, Star, Volume2, X } from 'lucide-react';
import { isLearned } from '../lib/fsrs';
import { posLabel } from '../lib/pos';
import { speakWord } from '../lib/tts';
import type {
  ActiveDeckSession,
  MaskMode,
  StudyMode,
  VocaSettings,
  VocaState,
  WordEntry,
  WordProgress,
} from '../types/voca';
import { FreqLabel, OtherMeanings } from './OtherMeanings';
import { StudyHeader } from './StudyHeader';
import { WordNotes } from './WordNotes';
import { Button, Chip, IconButton, Segmented, StudyFrame } from './ui';

export const MASK_OPTIONS = [
  ['none', '다 보기'],
  ['meaning', '뜻 가리기'],
  ['word', '단어 가리기'],
] as const;

interface HideMaskListProps {
  session: ActiveDeckSession;
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onSwitchMode: (mode: StudyMode, filteredIds?: string[]) => void;
  onSetStatus: (wordId: string, status: WordProgress['status']) => void;
  onToggleStar: (wordId: string) => void;
  onUpdateSettings: (patch: Partial<VocaSettings>) => void;
  onClose: () => void;
}

export const HideMaskList: React.FC<HideMaskListProps> = ({
  session,
  wordsMap,
  state,
  onSwitchMode,
  onSetStatus,
  onToggleStar,
  onUpdateSettings,
  onClose,
}) => {
  const maskMode: MaskMode = state.settings.cardMask;
  const [onlyUnmemorized, setOnlyUnmemorized] = useState(false);
  const [peekIds, setPeekIds] = useState<Record<string, boolean>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const words = useMemo(
    () => session.wordIds.map((id) => wordsMap[id]).filter((w): w is WordEntry => Boolean(w)),
    [session.wordIds, wordsMap],
  );
  const unmemorized = useMemo(
    () => words.filter((w) => !isLearned(state.progress[w.id])),
    [words, state.progress],
  );
  const visibleWords = onlyUnmemorized ? unmemorized : words;

  const say = (text: string) =>
    speakWord(text, { accent: state.settings.accent, rate: state.settings.speechRate });

  return (
    <StudyFrame>
      <StudyHeader
        session={session}
        rightText={`${visibleWords.length}개`}
        onSwitchMode={(m) => onSwitchMode(m)}
        onClose={onClose}
      />

      <div className="shrink-0 space-y-2.5 border-b border-line px-4 pt-3 pb-3">
        <Segmented
          label="가리기"
          options={MASK_OPTIONS}
          value={maskMode}
          onChange={(m) => {
            onUpdateSettings({ cardMask: m });
            setPeekIds({});
          }}
        />
        <Chip active={onlyUnmemorized} onClick={() => setOnlyUnmemorized((v) => !v)}>
          못 외운 단어만 {unmemorized.length}
        </Chip>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-[max(2rem,env(safe-area-inset-bottom))]">
        {visibleWords.length > 0 ? (
          <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-card">
            {visibleWords.map((w) => {
              const prog = state.progress[w.id];
              const learned = isLearned(prog);
              const unknown = prog?.status === 'unknown';
              const peeked = Boolean(peekIds[w.id]);
              const covered = maskMode !== 'none' && !peeked;
              const expanded = expandedId === w.id && !covered;
              return (
                <li
                  key={w.id}
                  className="lazy-row relative"
                  style={{
                    boxShadow: learned
                      ? 'inset 4px 0 0 var(--green)'
                      : unknown
                        ? 'inset 4px 0 0 var(--accent)'
                        : undefined,
                  }}
                >
                  <div className="flex items-center gap-0.5 pr-1">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => {
                        // 가린 상태에서는: 한 번 누르면 답, 한 번 더 누르면 자세히, 또 누르면 다시 가림
                        if (covered) {
                          setPeekIds((p) => ({ ...p, [w.id]: true }));
                        } else if (!expanded) {
                          setExpandedId(w.id);
                        } else {
                          setExpandedId(null);
                          setPeekIds((p) => ({ ...p, [w.id]: false }));
                        }
                      }}
                      className="min-h-[4.75rem] min-w-0 flex-1 py-3 pr-1 pl-4 text-left active:bg-subtle"
                    >
                      <span
                        aria-hidden={covered && maskMode === 'word'}
                        className={`headword inline-block text-[1.3125rem] ${
                          covered && maskMode === 'word' ? 'cover-strip px-1.5' : ''
                        }`}
                      >
                        {w.word}
                      </span>
                      <span className="mt-1 block text-[0.9375rem] leading-snug font-medium text-soft">
                        <span
                          aria-hidden={covered && maskMode === 'meaning'}
                          className={covered && maskMode === 'meaning' ? 'cover-strip px-1.5' : ''}
                        >
                          {w.meaning}
                        </span>
                      </span>
                    </button>
                    <IconButton label={`${w.word} 발음 듣기`} onClick={() => say(w.word)} className="text-muted">
                      <Volume2 className="h-5 w-5" />
                    </IconButton>
                    <IconButton
                      label="모르는 단어로 표시"
                      aria-pressed={unknown}
                      onClick={() => onSetStatus(w.id, unknown ? 'learning' : 'unknown')}
                      className={unknown ? 'bg-accent-soft text-accent' : 'text-muted'}
                    >
                      <X className="h-5 w-5" strokeWidth={2.4} />
                    </IconButton>
                    <IconButton
                      label="외운 단어로 표시"
                      aria-pressed={learned}
                      onClick={() => onSetStatus(w.id, learned ? 'learning' : 'mastered')}
                      className={learned ? 'bg-green-soft text-green' : 'text-muted'}
                    >
                      <Check className="h-5 w-5" strokeWidth={2.4} />
                    </IconButton>
                  </div>

                  {expanded && (
                    <div className="animate-fade-in space-y-3 px-4 pt-0.5 pb-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[0.8125rem] text-muted">
                          <span className="font-semibold text-soft">{posLabel(w.pos, { detail: true })}</span>
                          {w.ipaUs && <span className="ml-2">{w.ipaUs}</span>}
                          <FreqLabel freq={w.freq} className="ml-2" />
                        </p>
                        <StarButton
                          starred={Boolean(prog?.starred)}
                          onClick={() => onToggleStar(w.id)}
                        />
                      </div>
                      {w.notes && <WordNotes notes={w.notes} />}
                      <Example word={w} onSpeak={say} />
                      <OtherMeanings word={w} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="px-6 py-20 text-center">
            <p className="text-xl font-extrabold">
              {words.length ? '모두 외웠어요' : '보여 줄 단어가 없어요'}
            </p>
            {words.length > 0 && (
              <>
                <p className="mt-1.5 text-[0.9375rem] text-soft">이 단어장에 남은 단어가 없어요.</p>
                <Button tone="plain" className="mt-6" onClick={() => setOnlyUnmemorized(false)}>
                  전체 목록 보기
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </StudyFrame>
  );
};

/** 별표 = 즐겨찾기 */
export const StarButton: React.FC<{ starred: boolean; large?: boolean; onClick: () => void }> = ({
  starred,
  large = false,
  onClick,
}) => {
  // 방금 눌러서 켰을 때만 통통 튄다 (이미 별표가 있는 카드로 넘어갈 때는 가만히)
  const [justAdded, setJustAdded] = useState(false);
  return (
    <IconButton
      label={starred ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기'}
      aria-pressed={starred}
      onClick={(e) => {
        e.stopPropagation();
        setJustAdded(!starred);
        onClick();
      }}
      className={starred ? 'text-star' : 'text-muted'}
    >
      <Star
        className={`${large ? 'h-[1.625rem] w-[1.625rem]' : 'h-5 w-5'} ${starred ? 'fill-current' : ''} ${
          starred && justAdded ? 'animate-star' : ''
        }`}
        strokeWidth={1.8}
      />
    </IconButton>
  );
};

/** 예문 (누르면 읽어 줌) + 해석 */
export const Example: React.FC<{ word: WordEntry; onSpeak: (text: string) => void }> = ({
  word,
  onSpeak,
}) => {
  if (!word.example) return null;
  return (
    <button
      type="button"
      aria-label={`예문 듣기: ${word.example}`}
      onClick={(e) => {
        e.stopPropagation();
        onSpeak(word.example);
      }}
      className="block w-full rounded-xl bg-subtle px-3.5 py-3 text-left"
    >
      <span className="block text-[0.9375rem] leading-normal font-medium text-ink">
        {word.example}
        <Volume2 className="ml-1.5 inline h-4 w-4 align-[-0.15em] text-muted" />
      </span>
      {word.exampleKo && (
        <span className="mt-1 block text-[0.8125rem] leading-normal text-muted">{word.exampleKo}</span>
      )}
    </button>
  );
};
