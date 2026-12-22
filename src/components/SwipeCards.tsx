import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, SlidersHorizontal, Volume2 } from 'lucide-react';
import { isLearned } from '../lib/fsrs';
import { posLabel } from '../lib/pos';
import { speakWord, stopSpeaking } from '../lib/tts';
import type {
  ActiveDeckSession,
  MaskMode,
  StudyMode,
  VocaSettings,
  VocaState,
  WordEntry,
} from '../types/voca';
import { CardViewSheet } from './CardViewSheet';
import { Example, StarButton } from './HideMaskList';
import { FreqLabel, OtherMeanings } from './OtherMeanings';
import { StudyDone } from './StudyDone';
import { StudyHeader } from './StudyHeader';
import { WordNotes } from './WordNotes';
import { IconButton, StudyFrame } from './ui';

interface SwipeCardsProps {
  session: ActiveDeckSession;
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onSwitchMode?: (mode: StudyMode) => void;
  /** 뜻까지 본 단어 ('오늘 공부한 단어'로 센다) */
  onSeen: (wordId: string) => void;
  onToggleStar: (wordId: string) => void;
  onUpdateSettings: (patch: Partial<VocaSettings>) => void;
  onClose: () => void;
  /** 처음부터 자동 넘김으로 시작 (예전 '깜빡이' 주소로 들어온 경우) */
  autoStart?: boolean;
}

/** 이만큼은 뜻을 보고 있어야 공부한 것으로 센다. 휙휙 넘긴 카드는 세지 않는다 */
const SEEN_MS = 800;

export const SwipeCards: React.FC<SwipeCardsProps> = ({
  session,
  wordsMap,
  state,
  onSwitchMode,
  onSeen,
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
  const [viewOpen, setViewOpen] = useState(false);
  const closeView = useCallback(() => setViewOpen(false), []);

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

  // 같은 화면에서 단어장이 바뀐 경우에만 처음부터 (처음 열릴 때는 이미 1번 카드다)
  const lastIdsRef = useRef(baseIds);
  useEffect(() => {
    if (lastIdsRef.current === baseIds) return;
    lastIdsRef.current = baseIds;
    setQueue(baseIds);
    setIdx(0);
    setOnlyUnmemorized(false);
    setRevealed(false);
    resetDrag();
  }, [baseIds, resetDrag]);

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

  const covered = maskMode !== 'none' && !revealed;
  const shownId = word?.id;
  useEffect(() => {
    if (!shownId || covered) return undefined;
    const t = window.setTimeout(() => onSeen(shownId), SEEN_MS);
    return () => window.clearTimeout(t);
  }, [shownId, covered, onSeen]);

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
      if (done || !word || viewOpen) return;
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
  }, [done, word, viewOpen, goNext, goPrev, stopAutoPlay, maskMode, state.settings.accent, state.settings.speechRate]);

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
        note="카드를 넘기는 것만으로는 외운 단어가 늘지 않아요. 퀴즈에서 맞히면 외운 단어로 세고, 다시 볼 날도 정해 드려요."
        primary={
          onSwitchMode ? { label: '퀴즈로 확인하기', onClick: () => onSwitchMode('quiz') } : undefined
        }
        secondary={
          remaining.length > 0 && remaining.length < baseIds.length
            ? {
                label: `못 외운 ${remaining.length.toLocaleString()}개만 다시 보기`,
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
  const wordIsAnswer = maskMode === 'word';
  const say = (text: string) =>
    speakWord(text, { accent: state.settings.accent, rate: state.settings.speechRate });
  const ipa = state.settings.accent === 'UK' && word.ipaUk ? word.ipaUk : word.ipaUs;

  return (
    <StudyFrame>
      <StudyHeader
        session={session}
        rightText={`${onlyUnmemorized ? '못 외운 ' : ''}${(idx + 1).toLocaleString()}/${queue.length.toLocaleString()}`}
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

      {/* 카드 */}
      <div className="flex min-h-0 flex-1 items-center overflow-hidden px-4 pt-4 pb-4">
        <div className="relative h-full max-h-[44rem] w-full">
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
              <div className="flex h-14 shrink-0 items-center gap-2 pr-1.5 pl-5 text-[0.8125rem] text-muted">
                <span className="font-semibold text-soft">{posLabel(word.pos, { detail: true })}</span>
                <FreqLabel freq={word.freq} />
                <span className="flex-1" />
                {isLearned(prog) ? (
                  <span className="rounded-md bg-green-soft px-2 py-1 text-xs font-bold text-green">외움</span>
                ) : prog?.status === 'unknown' ? (
                  <span className="rounded-md bg-accent-soft px-2 py-1 text-xs font-bold text-accent">모름</span>
                ) : null}
                <StarButton large starred={Boolean(prog?.starred)} onClick={() => onToggleStar(word.id)} />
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

              {/* 답 쪽: 아이보리 덮개로 가리는 자리 */}
              <div className="relative mx-3 mb-3 min-h-0 flex-1 overflow-hidden rounded-[14px]">
                <div
                  className="scroll-fade h-full touch-pan-y overflow-y-auto overscroll-contain px-2 pt-1 pb-7"
                  // 덮개 가장자리로 답이 비치지 않게. 덮개가 다 덮인 뒤에 숨긴다
                  style={{ opacity: covered ? 0 : 1, transition: covered ? 'opacity 0s 300ms' : 'none' }}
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
                  <div className={`cover ${covered ? '' : 'is-off'}`} aria-hidden={!covered}>
                    <span className="text-[1.0625rem] font-bold">
                      {wordIsAnswer ? '눌러서 단어 보기' : '눌러서 뜻 보기'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 넘기기: 엄지가 닿는 맨 아래. 카드를 옆으로 밀어도 같다 */}
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          aria-label="이전 단어"
          disabled={idx === 0}
          onClick={() => {
            stopAutoPlay();
            goPrev();
          }}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-line bg-card text-ink transition-transform active:scale-[0.96] disabled:opacity-35"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>

        <div className="flex items-center">
          <BarButton
            icon={autoPlay ? Pause : Play}
            filled
            label={autoPlay ? '멈추기' : '자동 넘김'}
            active={autoPlay}
            onClick={autoPlay ? stopAutoPlay : () => setAutoPlay(true)}
          />
          <BarButton
            icon={SlidersHorizontal}
            label="보기"
            onClick={() => {
              stopAutoPlay();
              setViewOpen(true);
            }}
          />
        </div>

        <button
          type="button"
          aria-label="다음 단어"
          onClick={() => {
            stopAutoPlay();
            goNext();
          }}
          className="flex h-14 w-[5.25rem] shrink-0 items-center justify-center rounded-2xl bg-primary text-on-primary transition-transform active:scale-[0.96]"
        >
          <ChevronRight className="h-6 w-6" />
        </button>
      </div>

      {viewOpen && (
        <CardViewSheet
          settings={state.settings}
          remaining={unmemorizedIds.length}
          onlyUnmemorized={onlyUnmemorized}
          onToggleFilter={toggleUnmemorizedFilter}
          onUpdateSettings={(patch) => {
            onUpdateSettings(patch);
            if (patch.cardMask) setRevealed(false);
          }}
          onClose={closeView}
        />
      )}
    </StudyFrame>
  );
};

const BarButton: React.FC<{
  icon: React.ElementType;
  label: string;
  filled?: boolean;
  active?: boolean;
  onClick: () => void;
}> = ({ icon: Icon, label, filled = false, active = false, onClick }) => (
  <button
    type="button"
    aria-pressed={active || undefined}
    onClick={onClick}
    className={`flex h-14 min-w-[4.5rem] flex-col items-center justify-center gap-1 rounded-2xl px-2 text-xs font-bold whitespace-nowrap transition-colors active:bg-subtle ${
      active ? 'bg-subtle text-ink' : 'text-soft'
    }`}
  >
    <Icon className={`h-5 w-5 ${filled ? 'fill-current' : ''}`} />
    {label}
  </button>
);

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
