import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isLearned } from '../lib/fsrs';
import { ChevronLeft, ChevronRight, RotateCcw, Star, Volume2 } from 'lucide-react';
import { StudyHeader } from './StudyHeader';
import { WordNotes } from './WordNotes';
import { previewIntervalLabel } from '../lib/fsrs';
import { speakWord, stopSpeaking } from '../lib/tts';
import type {
  AccentCode,
  ActiveDeckSession,
  FsrsRating,
  StudyMode,
  VocaSettings,
  VocaState,
  WordEntry,
} from '../types/voca';

interface SwipeCardsProps {
  session: ActiveDeckSession;
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onSwitchMode?: (mode: StudyMode) => void;
  onRateWord: (wordId: string, rating: FsrsRating) => void;
  onToggleStar: (wordId: string) => void;
  onUpdateSettings: (patch: Partial<VocaSettings>) => void;
  onClose: () => void;
}

type CardMaskMode = 'meaning' | 'word' | 'none';
const ACCENT_ORDER: AccentCode[] = ['US', 'UK', 'AU'];

export const SwipeCards: React.FC<SwipeCardsProps> = ({
  session,
  wordsMap,
  state,
  onSwitchMode,
  onRateWord,
  onToggleStar,
  onUpdateSettings,
  onClose,
}) => {
  const baseIds = useMemo(
    () => session.wordIds.filter((id) => Boolean(wordsMap[id])),
    [session.wordIds, wordsMap],
  );

  const [onlyUnmemorized, setOnlyUnmemorized] = useState(false);
  const [queue, setQueue] = useState<string[]>(baseIds);
  const [idx, setIdx] = useState(0);
  const [maskMode, setMaskMode] = useState<CardMaskMode>('none');
  const [revealed, setRevealed] = useState(false);
  const [animDir, setAnimDir] = useState<'next' | 'prev' | null>(null);

  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const movedRef = useRef(false);
  const horizontalLockRef = useRef<boolean | null>(null);

  // 세션이 바뀌면 큐 리셋
  useEffect(() => {
    setQueue(baseIds);
    setIdx(0);
    setOnlyUnmemorized(false);
    setRevealed(false);
    setDragX(0);
  }, [session.id, baseIds]);

  const unmemorizedIds = useMemo(
    () => baseIds.filter((id) => !isLearned(state.progress[id])),
    [baseIds, state.progress],
  );

  const masteredInDeck = baseIds.length - unmemorizedIds.length;
  const curId = queue[idx];
  const word = curId ? wordsMap[curId] : undefined;
  const done = queue.length > 0 && idx >= queue.length;

  useEffect(() => {
    setRevealed(false);
    setDragX(0);
    if (word && state.settings.autoSpeak && maskMode !== 'word') {
      speakWord(word.word, {
        accent: state.settings.accent,
        rate: state.settings.speechRate,
      });
    }
    return () => stopSpeaking();
  }, [
    idx,
    curId,
    maskMode,
    state.settings.autoSpeak,
    state.settings.accent,
    state.settings.speechRate,
    word,
  ]);

  const goNext = useCallback(() => {
    if (idx >= queue.length) return;
    stopSpeaking();
    setAnimDir('next');
    setDragX(0);
    setRevealed(false);
    setIdx((i) => i + 1);
  }, [idx, queue.length]);

  const goPrev = useCallback(() => {
    if (idx <= 0) return;
    stopSpeaking();
    setAnimDir('prev');
    setDragX(0);
    setRevealed(false);
    setIdx((i) => i - 1);
  }, [idx]);

  const commitRating = useCallback(
    (rating: FsrsRating) => {
      if (!curId) return;
      stopSpeaking();
      onRateWord(curId, rating);
      setAnimDir('next');
      setDragX(0);
      setRevealed(false);
      setIdx((i) => i + 1);
    },
    [curId, onRateWord],
  );

  // 키보드 좌/우 화살표 & 스페이스바 지원 (데스크톱/태블릿에서도 워드마스터처럼 넘기기)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (done || !word) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        if (maskMode !== 'none') setRevealed((r) => !r);
        else {
          speakWord(word.word, {
            accent: state.settings.accent,
            rate: state.settings.speechRate,
          });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [done, word, goNext, goPrev, maskMode, state.settings.accent, state.settings.speechRate]);

  const toggleUnmemorizedFilter = () => {
    stopSpeaking();
    if (!onlyUnmemorized) {
      if (unmemorizedIds.length === 0) return;
      setQueue(unmemorizedIds);
      setIdx(0);
      setOnlyUnmemorized(true);
    } else {
      setQueue(baseIds);
      setIdx(0);
      setOnlyUnmemorized(false);
    }
  };

  const cycleAccent = () => {
    const nextIdx = (ACCENT_ORDER.indexOf(state.settings.accent) + 1) % ACCENT_ORDER.length;
    onUpdateSettings({ accent: ACCENT_ORDER[nextIdx] });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    // 모바일 OS 화면 가장자리 뒤로가기 제스처 영역(양끝 22px)은 가로채지 않음
    if (e.pointerType === 'touch' && (e.clientX < 22 || e.clientX > window.innerWidth - 22)) {
      return;
    }
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    movedRef.current = false;
    horizontalLockRef.current = null;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (horizontalLockRef.current === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      horizontalLockRef.current = Math.abs(dx) >= Math.abs(dy);
    }
    if (horizontalLockRef.current === false) return;

    if (Math.abs(dx) > 8) movedRef.current = true;
    // 첫 번째 카드에서 오른쪽으로 당길 때는 탄성 저항
    if (idx === 0 && dx > 0) {
      setDragX(dx * 0.25);
    } else {
      setDragX(dx);
    }
  };

  const onPointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    horizontalLockRef.current = null;

    // 왼쪽으로 밀면 다음 단어, 오른쪽으로 밀면 이전 단어 (워드마스터 페이지 넘김 방식)
    if (dragX < -55) {
      goNext();
    } else if (dragX > 55 && idx > 0) {
      goPrev();
    } else {
      setDragX(0);
    }
  };

  const handleCardTap = () => {
    if (movedRef.current || !word) return;
    if (maskMode === 'none') {
      speakWord(word.word, {
        accent: state.settings.accent,
        rate: state.settings.speechRate,
      });
      return;
    }
    const nextReveal = !revealed;
    setRevealed(nextReveal);
    if (nextReveal && maskMode === 'word') {
      speakWord(word.word, {
        accent: state.settings.accent,
        rate: state.settings.speechRate,
      });
    }
  };

  if (done) {
    const remainingUnmemorized = baseIds.filter(
      (id) => !isLearned(state.progress[id]),
    );
    return (
      <div className="fixed inset-0 z-50 mx-auto flex max-w-[440px] flex-col border-x border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]">
        <StudyHeader
          session={session}
          rightText="완료"
          onSwitchMode={onSwitchMode}
          onClose={onClose}
        />
        <div className="flex flex-1 flex-col items-start justify-center px-7">
          <span className="font-mono-num text-[11px] tracking-[0.15em] text-[var(--accent)]">
            DECK COMPLETE
          </span>
          <h2 className="font-editorial mt-2 text-[36px] font-semibold leading-tight text-[var(--ink)]">
            Well done.
          </h2>
          <p className="mt-1 text-[13.5px] text-[var(--muted)]">{session.title}</p>

          <div className="mt-8 grid w-full grid-cols-2 border-y border-[var(--line-strong)] py-4">
            <div>
              <div className="font-mono-num text-[26px] font-semibold text-[var(--olive)]">
                {masteredInDeck}
                <span className="ml-1 font-sans text-[13px] font-semibold">단어</span>
              </div>
              <div className="text-[11.5px] font-medium text-[var(--muted)]">암기 완료</div>
            </div>
            <div className="border-l border-[var(--line)] pl-5">
              <div className="font-mono-num text-[26px] font-semibold text-[var(--accent)]">
                {remainingUnmemorized.length}
                <span className="ml-1 font-sans text-[13px] font-semibold">단어</span>
              </div>
              <div className="text-[11.5px] font-medium text-[var(--muted)]">미암기</div>
            </div>
          </div>

          <div className="mt-8 flex w-full flex-col gap-2.5">
            {remainingUnmemorized.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQueue(remainingUnmemorized);
                  setOnlyUnmemorized(true);
                  setIdx(0);
                }}
                className="archival-btn w-full bg-[var(--accent)] py-3 text-[13.5px] font-bold text-white"
              >
                미암기 {remainingUnmemorized.length}단어만 다시 보기
              </button>
            )}
            <div className="flex w-full gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setQueue(baseIds);
                  setOnlyUnmemorized(false);
                  setIdx(0);
                }}
                className="archival-btn inline-flex flex-1 items-center justify-center gap-1.5 bg-[var(--card)] py-3 text-[13.5px] font-bold text-[var(--ink)]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> 처음부터
              </button>
              <button
                type="button"
                onClick={onClose}
                className="archival-btn flex-1 bg-[var(--ink)] py-3 text-[13.5px] font-bold text-[var(--paper)]"
              >
                목차로
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!word) {
    return (
      <div className="fixed inset-0 z-50 mx-auto flex max-w-[440px] flex-col border-x border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]">
        <StudyHeader session={session} onSwitchMode={onSwitchMode} onClose={onClose} />
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <p className="text-[14px] text-[var(--muted)]">표시할 단어가 없습니다.</p>
        </div>
      </div>
    );
  }

  const prog = state.progress[word.id];
  const isStarred = Boolean(prog?.starred);
  const isMastered = isLearned(prog);
  const isUnknown = prog?.status === 'unknown';

  const hideMeaning = maskMode === 'meaning' && !revealed;
  const hideWord = maskMode === 'word' && !revealed;
  const showDetails = maskMode === 'none' || revealed;

  const nextCueOpacity = Math.min(1, Math.max(0, (-dragX - 18) / 55));
  const prevCueOpacity = idx > 0 ? Math.min(1, Math.max(0, (dragX - 18) / 55)) : 0;
  const progressPct = queue.length > 0 ? ((idx + 1) / queue.length) * 100 : 0;

  return (
    <div className="fixed inset-0 z-50 mx-auto flex max-w-[440px] flex-col border-x border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]">
      <StudyHeader
        session={session}
        rightText={`${idx + 1}/${queue.length}단어`}
        onSwitchMode={(m) => {
          stopSpeaking();
          onSwitchMode?.(m);
        }}
        onClose={() => {
          stopSpeaking();
          onClose();
        }}
      />

      {/* 2px 미니멀 진행선 */}
      <div className="h-[2px] w-full bg-[var(--line)]">
        <div
          className="h-full bg-[var(--accent)] transition-[width] duration-200"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* 초심플 1줄 워드마스터 가림막 · 억양 · 별표 바 */}
      <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-2.5 text-[12px]">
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
                setRevealed(false);
              }}
              className={`font-bold transition-colors ${
                maskMode === k
                  ? 'text-[var(--accent)] underline underline-offset-4'
                  : 'text-[var(--muted)] hover:text-[var(--ink-soft)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggleUnmemorizedFilter}
            disabled={!onlyUnmemorized && unmemorizedIds.length === 0}
            className={`font-mono-num text-[11.5px] font-semibold disabled:opacity-40 ${
              onlyUnmemorized ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
            }`}
          >
            미암기 {unmemorizedIds.length}단어
          </button>

          <button
            type="button"
            onClick={cycleAccent}
            aria-label="발음 억양 전환"
            className="font-mono-num text-[11.5px] font-semibold text-[var(--ink-soft)] hover:text-[var(--accent)]"
          >
            {state.settings.accent}
          </button>

          <button
            type="button"
            onClick={() => onToggleStar(word.id)}
            aria-label="별표"
            style={{ color: isStarred ? 'var(--amber)' : 'var(--muted)' }}
          >
            <Star className={`h-4 w-4 ${isStarred ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>

      {/* 워드마스터 1단어 아카이브 카드 스테이지 */}
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-5 py-4">
        <div className="relative w-full">
          {/* 뒤쪽 쌓인 종이 카드 1장 (물리적 단어장 덱 느낌) */}
          {idx + 1 < queue.length && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 translate-x-[5px] translate-y-[5px] border border-[var(--line-strong)] bg-[var(--subtle)] opacity-75"
            />
          )}

          {/* 활성 단어 카드 */}
          <div
            key={`${curId}-${idx}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onClick={handleCardTap}
            style={{
              transform: `translateX(${dragX}px) rotate(${dragX * 0.025}deg)`,
              transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className={`index-card swipe-card relative flex min-h-[380px] w-full cursor-pointer flex-col p-6 select-none ${
              animDir === 'next' ? 'animate-fade-up' : ''
            }`}
          >
            {/* 옆으로 밀 때 방향 안내 배지 */}
            {nextCueOpacity > 0.05 && (
              <div
                style={{ opacity: nextCueOpacity, borderColor: 'var(--ink)', color: 'var(--ink)' }}
                className="font-mono-num pointer-events-none absolute top-5 right-5 border px-2 py-0.5 text-[10.5px] font-semibold tracking-[0.1em]"
              >
                다음 단어 →
              </div>
            )}
            {prevCueOpacity > 0.05 && (
              <div
                style={{ opacity: prevCueOpacity, borderColor: 'var(--ink)', color: 'var(--ink)' }}
                className="font-mono-num pointer-events-none absolute top-5 left-5 border px-2 py-0.5 text-[10.5px] font-semibold tracking-[0.1em]"
              >
                ← 이전 단어
              </div>
            )}

            {/* 카드 상단 인덱스 헤더 */}
            <div className="font-mono-num flex items-center justify-between border-b border-[var(--line)] pb-3 text-[11px] text-[var(--muted)]">
              <div className="flex items-center gap-2">
                <span>NO. {String(idx + 1).padStart(2, '0')}</span>
                <span>·</span>
                <span>{word.pos}</span>
                {word.freq >= 2 && (
                  <span className="font-semibold text-[var(--accent)]">· {word.freq}권 출현</span>
                )}
              </div>

              {isMastered && (
                <span className="font-sans text-[11px] font-bold text-[var(--olive)]">암기됨</span>
              )}
              {isUnknown && (
                <span className="font-sans text-[11px] font-bold text-[var(--accent)]">복습 필요</span>
              )}
            </div>

            {/* 카드 본문 — 한 단어에 온전히 집중 */}
            <div className="my-auto py-5 text-left">
              {maskMode !== 'word' ? (
                <>
                  <h2 className="font-editorial text-[42px] font-semibold leading-[1.08] tracking-[-0.02em] text-[var(--ink)]">
                    {word.word}
                  </h2>

                  <div className="mt-3 flex items-center gap-3">
                    <button
                      type="button"
                      aria-label={`${word.word} 발음 듣기`}
                      onClick={(e) => {
                        e.stopPropagation();
                        speakWord(word.word, {
                          accent: state.settings.accent,
                          rate: state.settings.speechRate,
                        });
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--line-strong)] text-[var(--ink)] transition-colors hover:bg-[var(--ink)] hover:text-[var(--paper)]"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                    {(word.ipaUs || word.ipaUk) && (
                      <span className="font-mono-num text-[12.5px] text-[var(--muted)]">
                        {state.settings.accent === 'UK' && word.ipaUk
                          ? `UK ${word.ipaUk}`
                          : word.ipaUs}
                      </span>
                    )}
                  </div>

                  {/* 뜻 & 예문 영역 */}
                  <div className="mt-6 border-t border-[var(--line)] pt-5">
                    {hideMeaning ? (
                      <div className="py-3">
                        <span className="inline-block border-b border-dashed border-[var(--muted)] pb-0.5 text-[14px] font-semibold text-[var(--muted)]">
                          카드를 탭해서 뜻 확인
                        </span>
                      </div>
                    ) : (
                      <div className="animate-fade-up space-y-2.5">
                        <p className="text-[22px] font-bold leading-snug text-[var(--ink)]">
                          {word.meaning}
                        </p>
                        {word.notes && (
                          <div className="pt-0.5">
                            <WordNotes notes={word.notes} />
                          </div>
                        )}
                        {word.example && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                speakWord(word.example, {
                                  accent: state.settings.accent,
                                  rate: state.settings.speechRate,
                                });
                              }}
                              className="font-editorial block text-left text-[15px] italic leading-snug text-[var(--ink-soft)] hover:text-[var(--ink)] focus:outline-none focus-visible:underline"
                            >
                              “{word.example}”
                            </button>
                            {word.exampleKo && (
                              <p className="mt-1 text-[12.5px] leading-snug text-[var(--muted)]">
                                {word.exampleKo}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* 단어 가림 모드 (한글 뜻 먼저 보고 영단어 떠올리기) */
                <>
                  <h2 className="text-[28px] font-bold leading-snug text-[var(--ink)]">
                    {word.meaning}
                  </h2>

                  <div className="mt-6 border-t border-[var(--line)] pt-5">
                    {hideWord ? (
                      <div className="py-3">
                        <span className="inline-block border-b border-dashed border-[var(--muted)] pb-0.5 text-[14px] font-semibold text-[var(--muted)]">
                          카드를 탭해서 영단어 확인
                        </span>
                      </div>
                    ) : (
                      <div className="animate-fade-up space-y-2.5">
                        <div className="flex items-center gap-3">
                          <p className="font-editorial text-[34px] font-semibold leading-none text-[var(--ink)]">
                            {word.word}
                          </p>
                          <button
                            type="button"
                            aria-label={`${word.word} 발음 듣기`}
                            onClick={(e) => {
                              e.stopPropagation();
                              speakWord(word.word, {
                                accent: state.settings.accent,
                                rate: state.settings.speechRate,
                              });
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--line-strong)] text-[var(--ink)]"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {showDetails && word.notes && (
                          <div className="pt-0.5">
                            <WordNotes notes={word.notes} />
                          </div>
                        )}
                        {showDetails && word.example && (
                          <div className="pt-0.5">
                            <p className="font-editorial text-[14.5px] italic text-[var(--ink-soft)]">
                              “{word.example}”
                            </p>
                            {word.exampleKo && (
                              <p className="mt-0.5 text-[12px] text-[var(--muted)]">
                                {word.exampleKo}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 하단 1줄 컨트롤: [이전] | 모름 · 애매 · 외웠음 | [다음] */}
      <div className="flex items-stretch border-t border-[var(--line-strong)] bg-[var(--card)] pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          onClick={goPrev}
          disabled={idx === 0}
          aria-label="이전 단어"
          className="flex w-12 shrink-0 items-center justify-center border-r border-[var(--line)] text-[var(--ink)] transition-colors hover:bg-[var(--subtle)] disabled:opacity-25"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => commitRating('again')}
          className="flex flex-1 flex-col items-center justify-center border-r border-[var(--line)] py-3 transition-colors hover:bg-[var(--accent-soft)]"
        >
          <span className="text-[13.5px] font-bold text-[var(--accent)]">모름</span>
          <span className="font-mono-num mt-0.5 text-[10px] text-[var(--muted)]">
            {previewIntervalLabel(prog, word.id, 'again')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => commitRating('hard')}
          className="flex flex-1 flex-col items-center justify-center border-r border-[var(--line)] py-3 transition-colors hover:bg-[var(--subtle)]"
        >
          <span className="text-[13.5px] font-bold text-[var(--ink)]">애매</span>
          <span className="font-mono-num mt-0.5 text-[10px] text-[var(--muted)]">
            {previewIntervalLabel(prog, word.id, 'hard')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => commitRating('good')}
          className="flex flex-1 flex-col items-center justify-center border-r border-[var(--line)] py-3 transition-colors hover:bg-[var(--olive-soft)]"
        >
          <span className="text-[13.5px] font-bold text-[var(--olive)]">외웠음</span>
          <span className="font-mono-num mt-0.5 text-[10px] text-[var(--muted)]">
            {previewIntervalLabel(prog, word.id, 'good')}
          </span>
        </button>

        <button
          type="button"
          onClick={goNext}
          aria-label="다음 단어"
          className="flex w-12 shrink-0 items-center justify-center text-[var(--ink)] transition-colors hover:bg-[var(--subtle)]"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
};
