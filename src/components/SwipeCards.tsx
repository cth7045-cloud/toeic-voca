import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Volume2 } from 'lucide-react';
import { isLearned, previewIntervalLabel } from '../lib/fsrs';
import { posLabel } from '../lib/pos';
import { ACCENT_META, speakWord, stopSpeaking } from '../lib/tts';
import type {
  AccentCode,
  ActiveDeckSession,
  FsrsRating,
  MaskMode,
  StudyMode,
  VocaSettings,
  VocaState,
  WordEntry,
} from '../types/voca';
import { Example, MASK_OPTIONS, StarButton } from './HideMaskList';
import { FreqLabel, OtherMeanings } from './OtherMeanings';
import { StudyDone } from './StudyDone';
import { StudyHeader } from './StudyHeader';
import { WordNotes } from './WordNotes';
import { Chip, IconButton, Segmented, StudyFrame } from './ui';

interface SwipeCardsProps {
  session: ActiveDeckSession;
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onSwitchMode?: (mode: StudyMode) => void;
  onRateWord: (wordId: string, rating: FsrsRating) => void;
  onToggleStar: (wordId: string) => void;
  onUpdateSettings: (patch: Partial<VocaSettings>) => void;
  onClose: () => void;
  /** 처음부터 자동 넘김으로 시작 (예전 '깜빡이' 주소로 들어온 경우) */
  autoStart?: boolean;
}

const PAUSE_STEPS = [1.0, 1.5, 2.5, 4.0];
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
  autoStart = false,
}) => {
  const baseIds = useMemo(
    () => session.wordIds.filter((id) => Boolean(wordsMap[id])),
    [session.wordIds, wordsMap],
  );

  const [onlyUnmemorized, setOnlyUnmemorized] = useState(false);
  const [queue, setQueue] = useState<string[]>(baseIds);
  const [idx, setIdx] = useState(0);
  const maskMode: MaskMode = state.settings.cardMask;
  const [revealed, setRevealed] = useState(false);
  const [animDir, setAnimDir] = useState<'next' | 'prev' | null>(null);
  // 자동 넘김: 단어를 읽고 잠시 기다렸다가 뜻을 보여 준 뒤 다음 카드로 (예전 '깜빡이' 기능)
  const [autoPlay, setAutoPlay] = useState(autoStart);
  const autoTokenRef = useRef(0);

  // 드래그 중에는 React 상태를 건드리지 않고 카드 transform만 직접 바꿔서 끊김 없이 따라오게 함
  const cardRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const dragXRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const flyingRef = useRef(false);
  const flyTimerRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const samplesRef = useRef<{ x: number; t: number }[]>([]);
  const movedRef = useRef(false);
  const horizontalLockRef = useRef<boolean | null>(null);

  const applyCardTransform = useCallback((x: number, animate: boolean, ms = 220) => {
    const el = cardRef.current;
    if (!el) return;
    el.style.transition = animate
      ? `transform ${ms}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${ms}ms ease`
      : 'none';
    el.style.transform = `translate3d(${x}px, 0, 0) rotate(${x * 0.02}deg)`;
  }, []);

  const resetDrag = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    draggingRef.current = false;
    dragXRef.current = 0;
    horizontalLockRef.current = null;
  }, []);

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (flyTimerRef.current !== null) window.clearTimeout(flyTimerRef.current);
    },
    [],
  );

  // 세션이 바뀌면 큐 리셋
  useEffect(() => {
    setQueue(baseIds);
    setIdx(0);
    setOnlyUnmemorized(false);
    setRevealed(false);
    resetDrag();
  }, [session.id, baseIds, resetDrag]);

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
    if (word && !autoPlay && state.settings.autoSpeak && maskMode !== 'word') {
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
    resetDrag();
    setAnimDir('next');
    setRevealed(false);
    setIdx((i) => i + 1);
  }, [idx, queue.length, resetDrag]);

  const goPrev = useCallback(() => {
    if (idx <= 0) return;
    stopSpeaking();
    resetDrag();
    setAnimDir('prev');
    setRevealed(false);
    setIdx((i) => i - 1);
  }, [idx, resetDrag]);

  // 카드를 민 방향으로 화면 밖까지 날려 보낸 뒤 다음(이전) 카드로 바꿈
  const flyOut = useCallback(
    (dir: 'next' | 'prev') => {
      if (flyingRef.current) return;
      const width = cardRef.current?.offsetWidth ?? 360;
      flyingRef.current = true;
      applyCardTransform(dir === 'next' ? -width * 1.25 : width * 1.25, true, 200);
      if (cardRef.current) cardRef.current.style.opacity = '0';
      flyTimerRef.current = window.setTimeout(() => {
        flyTimerRef.current = null;
        flyingRef.current = false;
        if (dir === 'next') goNext();
        else goPrev();
      }, 190);
    },
    [applyCardTransform, goNext, goPrev],
  );

  const commitRating = useCallback(
    (rating: FsrsRating) => {
      if (!curId) return;
      stopSpeaking();
      onRateWord(curId, rating);
      resetDrag();
      setAnimDir('next');
      setRevealed(false);
      setIdx((i) => i + 1);
    },
    [curId, onRateWord, resetDrag],
  );

  const stopAutoPlay = useCallback(() => {
    autoTokenRef.current += 1;
    setAutoPlay(false);
  }, []);

  useEffect(() => {
    if (!autoPlay || !word || done) return;
    const token = ++autoTokenRef.current;
    const alive = () => autoTokenRef.current === token;
    const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
    const pause = state.settings.blinkPauseSec;
    const opts = { accent: state.settings.accent, rate: state.settings.speechRate };

    const run = async () => {
      if (maskMode !== 'word') await speakWord(word.word, opts);
      if (!alive()) return;
      await sleep(pause * 1000);
      if (!alive()) return;
      if (maskMode !== 'none') setRevealed(true);
      if (maskMode === 'word') await speakWord(word.word, opts);
      if (!alive()) return;
      if (state.settings.blinkReadExample && word.example) {
        await speakWord(word.example, opts);
        if (!alive()) return;
      }
      await sleep(Math.max(1200, pause * 900));
      if (!alive()) return;
      if (idx + 1 >= queue.length) setAutoPlay(false);
      flyOut('next');
    };
    run();
    return () => {
      autoTokenRef.current += 1;
      stopSpeaking();
    };
  }, [
    autoPlay,
    word,
    done,
    idx,
    queue.length,
    maskMode,
    flyOut,
    state.settings.blinkPauseSec,
    state.settings.blinkReadExample,
    state.settings.accent,
    state.settings.speechRate,
  ]);

  // 키보드 좌/우 화살표 & 스페이스바 지원 (데스크톱/태블릿에서도 워드마스터처럼 넘기기)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (done || !word) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stopAutoPlay();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stopAutoPlay();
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
  }, [done, word, goNext, goPrev, stopAutoPlay, maskMode, state.settings.accent, state.settings.speechRate]);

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
    if (flyingRef.current) return;
    if (autoPlay && !(e.target as HTMLElement).closest('button')) stopAutoPlay();
    // 모바일 OS 화면 가장자리 뒤로가기 제스처 영역(양끝 22px)은 가로채지 않음
    if (e.pointerType === 'touch' && (e.clientX < 22 || e.clientX > window.innerWidth - 22)) {
      return;
    }
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    samplesRef.current = [{ x: e.clientX, t: e.timeStamp }];
    movedRef.current = false;
    horizontalLockRef.current = null;
    draggingRef.current = true;
    dragXRef.current = 0;
    applyCardTransform(0, false);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      // 카드 밖에서 마우스를 뗀 경우
      draggingRef.current = false;
      return;
    }
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (horizontalLockRef.current === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      horizontalLockRef.current = Math.abs(dx) >= Math.abs(dy);
      // 옆으로 미는 것이 확실해진 뒤에만 손가락을 붙잡는다. 그래야 카드 안의 버튼(예문 등) 위에서도 밀 수 있다
      if (horizontalLockRef.current) e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (horizontalLockRef.current === false) return;

    if (Math.abs(dx) > 8) movedRef.current = true;
    const samples = samplesRef.current;
    samples.push({ x: e.clientX, t: e.timeStamp });
    if (samples.length > 6) samples.shift();

    // 첫 번째 카드에서 오른쪽으로 당길 때는 탄성 저항
    dragXRef.current = idx === 0 && dx > 0 ? dx * 0.25 : dx;
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (draggingRef.current) applyCardTransform(dragXRef.current, false);
      });
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    horizontalLockRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    // 밀고 나서 바로 따라오는 '눌림'만 무시하고 원래대로
    if (movedRef.current) {
      window.setTimeout(() => {
        movedRef.current = false;
      }, 60);
    }

    const dx = dragXRef.current;
    // 손을 뗄 때의 속도(px/ms): 짧게 휙 밀어도 넘어가도록
    const samples = samplesRef.current;
    const first = samples[0];
    const elapsed = first ? e.timeStamp - first.t : 0;
    const velocity = first && elapsed > 0 ? (e.clientX - first.x) / elapsed : 0;
    const width = cardRef.current?.offsetWidth ?? 360;
    const distance = width * 0.22;

    // 왼쪽으로 밀면 다음 단어, 오른쪽으로 밀면 이전 단어
    if (dx < -distance || (dx < -24 && velocity < -0.45)) {
      flyOut('next');
    } else if (idx > 0 && (dx > distance || (dx > 24 && velocity > 0.45))) {
      flyOut('prev');
    } else {
      dragXRef.current = 0;
      applyCardTransform(0, true, 260);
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
    const remaining = unmemorizedIds;
    return (
      <StudyDone
        session={session}
        headline="끝까지 봤어요"
        stats={[
          { label: '외운 단어', value: `${masteredInDeck}개`, tone: 'green' },
          { label: '아직 못 외운 단어', value: `${remaining.length}개`, tone: 'accent' },
        ]}
        primary={
          remaining.length > 0
            ? {
                label: `못 외운 ${remaining.length}개만 다시 보기`,
                onClick: () => {
                  setQueue(remaining);
                  setOnlyUnmemorized(true);
                  setIdx(0);
                },
              }
            : undefined
        }
        onRetry={() => {
          setQueue(baseIds);
          setOnlyUnmemorized(false);
          setIdx(0);
        }}
        onSwitchMode={onSwitchMode}
        onClose={onClose}
      />
    );
  }

  if (!word) {
    return (
      <StudyFrame>
        <StudyHeader session={session} onSwitchMode={onSwitchMode} onClose={onClose} />
        <div className="flex flex-1 items-center justify-center px-6 text-center">
          <p className="text-base text-muted">보여 줄 단어가 없어요.</p>
        </div>
      </StudyFrame>
    );
  }

  const prog = state.progress[word.id];
  const covered = maskMode !== 'none' && !revealed;
  const wordIsAnswer = maskMode === 'word';
  const say = (text: string) =>
    speakWord(text, { accent: state.settings.accent, rate: state.settings.speechRate });
  const ipa = state.settings.accent === 'UK' && word.ipaUk ? word.ipaUk : word.ipaUs;

  const rate = (rating: FsrsRating) => {
    stopAutoPlay();
    commitRating(rating);
  };

  return (
    <StudyFrame>
      <StudyHeader
        session={session}
        rightText={`${(idx + 1).toLocaleString()}/${queue.length.toLocaleString()}`}
        progress={(idx + 1) / queue.length}
        onSwitchMode={(m) => {
          stopSpeaking();
          onSwitchMode?.(m);
        }}
        onClose={() => {
          stopSpeaking();
          onClose();
        }}
      />

      <div className="shrink-0 space-y-2.5 pt-3">
        <Segmented
          label="가리기"
          options={MASK_OPTIONS}
          value={maskMode}
          onChange={(m) => {
            onUpdateSettings({ cardMask: m });
            setRevealed(false);
          }}
          className="mx-4"
        />

        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4">
          {autoPlay ? (
            <>
              <Chip active onClick={stopAutoPlay}>
                <Pause className="h-4 w-4 fill-current" /> 멈추기
              </Chip>
              <Chip
                aria-label={`뜻이 나오기까지 ${state.settings.blinkPauseSec}초 기다림. 눌러서 바꾸기`}
                onClick={() => {
                  const i = PAUSE_STEPS.indexOf(state.settings.blinkPauseSec);
                  onUpdateSettings({ blinkPauseSec: PAUSE_STEPS[(i + 1) % PAUSE_STEPS.length] });
                }}
              >
                {state.settings.blinkPauseSec}초 기다리기
              </Chip>
              <Chip
                active={state.settings.blinkReadExample}
                onClick={() => onUpdateSettings({ blinkReadExample: !state.settings.blinkReadExample })}
              >
                예문도 읽기
              </Chip>
            </>
          ) : (
            <>
              <Chip onClick={() => setAutoPlay(true)}>
                <Play className="h-4 w-4 fill-current" /> 자동 넘김
              </Chip>
              <Chip
                active={onlyUnmemorized}
                onClick={toggleUnmemorizedFilter}
                disabled={!onlyUnmemorized && unmemorizedIds.length === 0}
              >
                못 외운 단어만 {unmemorizedIds.length.toLocaleString()}
              </Chip>
              <Chip
                onClick={cycleAccent}
                aria-label={`발음 ${ACCENT_META[state.settings.accent].ko}. 눌러서 바꾸기`}
              >
                <Volume2 className="h-4 w-4" /> {ACCENT_META[state.settings.accent].ko}
              </Chip>
            </>
          )}
        </div>
      </div>

      {/* 카드 */}
      <div className="flex min-h-0 flex-1 items-center overflow-hidden px-4 pt-3 pb-4">
        <div className="relative h-full max-h-[38rem] w-full">
          {idx + 1 < queue.length && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 top-6 -bottom-2 rounded-3xl border border-line bg-card opacity-60"
            />
          )}

          {/* 바깥은 들어오는 동작, 안쪽은 손가락을 따라 움직이는 동작 */}
          <div
            key={`${curId}-${idx}`}
            className={`h-full ${
              animDir === 'next'
                ? 'animate-card-in-right'
                : animDir === 'prev'
                  ? 'animate-card-in-left'
                  : ''
            }`}
          >
            <div
              ref={cardRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onClickCapture={(e) => {
                if (!movedRef.current) return;
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={handleCardTap}
              className="swipe-card relative flex h-full w-full cursor-pointer flex-col rounded-3xl border border-line bg-card shadow-card select-none"
            >
              <div className="flex h-12 shrink-0 items-center gap-2 pr-1.5 pl-5 text-[0.8125rem] text-muted">
                <span className="font-semibold text-soft">{posLabel(word.pos, { detail: true })}</span>
                <FreqLabel freq={word.freq} />
                <span className="flex-1" />
                {isLearned(prog) ? (
                  <span className="rounded-md bg-green-soft px-2 py-1 text-xs font-bold text-green">외움</span>
                ) : prog?.status === 'unknown' ? (
                  <span className="rounded-md bg-accent-soft px-2 py-1 text-xs font-bold text-accent">모름</span>
                ) : null}
                <StarButton starred={Boolean(prog?.starred)} onClick={() => onToggleStar(word.id)} />
              </div>

              {/* 문제 쪽: 단어(또는 뜻). 카드마다 같은 자리에 온다 */}
              <div className="flex min-h-[6.75rem] shrink-0 flex-col justify-end px-5 pb-3">
                {wordIsAnswer ? (
                  <h2 className={`font-extrabold ${meaningSize(word.meaning)}`}>{word.meaning}</h2>
                ) : (
                  <>
                    <h2 className={`headword ${headwordSize(word.word)}`}>{word.word}</h2>
                    <SpeakLine word={word.word} ipa={ipa} onSpeak={say} />
                  </>
                )}
              </div>

              {/* 답 쪽: 빨간 시트로 덮는 자리 */}
              <div className="relative mx-3 mb-3 min-h-0 flex-1 overflow-hidden rounded-[14px]">
                <div
                  className="scroll-fade h-full touch-pan-y overflow-y-auto overscroll-contain px-2 pt-1 pb-7"
                  aria-hidden={covered}
                  inert={covered}
                >
                  <div className="space-y-3 border-t border-line pt-3.5">
                    {wordIsAnswer ? (
                      <div>
                        <p className={`headword ${headwordSize(word.word)}`}>{word.word}</p>
                        <SpeakLine word={word.word} ipa={ipa} onSpeak={say} />
                      </div>
                    ) : (
                      <p className={`font-bold ${meaningSize(word.meaning)}`}>{word.meaning}</p>
                    )}
                    {word.notes && <WordNotes notes={word.notes} />}
                    <Example word={word} onSpeak={say} />
                    <OtherMeanings word={word} />
                  </div>
                </div>
                {maskMode !== 'none' && (
                  <div className={`red-sheet ${covered ? '' : 'is-off'}`} aria-hidden={!covered}>
                    <span className="text-base font-bold">
                      {wordIsAnswer ? '눌러서 단어 보기' : '눌러서 뜻 보기'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 평가 */}
      <div className="flex shrink-0 items-center gap-1.5 px-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <IconButton
          label="이전 단어"
          disabled={idx === 0}
          onClick={() => {
            stopAutoPlay();
            goPrev();
          }}
        >
          <ChevronLeft className="h-6 w-6" />
        </IconButton>
        {RATINGS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => rate(r.id)}
            className={`flex h-[3.75rem] flex-1 flex-col items-center justify-center rounded-2xl transition-transform active:scale-[0.97] ${r.className}`}
          >
            <span className="text-base leading-tight font-extrabold">{r.label}</span>
            <span className="mt-0.5 text-xs font-medium">{previewIntervalLabel(prog, word.id, r.id)}</span>
          </button>
        ))}
        <IconButton
          label="다음 단어"
          onClick={() => {
            stopAutoPlay();
            goNext();
          }}
        >
          <ChevronRight className="h-6 w-6" />
        </IconButton>
      </div>
    </StudyFrame>
  );
};

const RATINGS: { id: FsrsRating; label: string; className: string }[] = [
  { id: 'again', label: '모름', className: 'bg-accent-soft text-accent' },
  { id: 'hard', label: '애매', className: 'bg-amber-soft text-amber' },
  { id: 'good', label: '외웠음', className: 'bg-green-soft text-green' },
];

/** 긴 표현도 두 줄 안에 들어오도록 글자 크기를 단계로 줄인다 */
function headwordSize(word: string): string {
  const longest = Math.max(...word.split(' ').map((w) => w.length));
  if (word.length > 17 || longest > 13) return 'text-[1.75rem]';
  if (word.length > 11) return 'text-[2.25rem]';
  return 'text-[2.75rem]';
}

function meaningSize(meaning: string): string {
  if (meaning.length > 40) return 'text-lg leading-snug';
  if (meaning.length > 22) return 'text-xl leading-snug';
  return 'text-[1.625rem] leading-snug';
}

const SpeakLine: React.FC<{ word: string; ipa: string; onSpeak: (t: string) => void }> = ({
  word,
  ipa,
  onSpeak,
}) => (
  <div className="-ml-2.5 flex h-11 items-center">
    <IconButton
      label={`${word} 발음 듣기`}
      onClick={(e) => {
        e.stopPropagation();
        onSpeak(word);
      }}
      className="text-ink"
    >
      <Volume2 className="h-[1.375rem] w-[1.375rem]" />
    </IconButton>
    {ipa && <span className="text-[0.9375rem] text-muted">{ipa}</span>}
  </div>
);
