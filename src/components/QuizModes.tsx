import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Lightbulb, Volume2, X } from 'lucide-react';
import { isLearned, needsQuiz } from '../lib/fsrs';
import { posLabel } from '../lib/pos';
import {
  buildMatchRounds,
  cleanOptionMeaning,
  newSeed,
  pickDistractors,
  pickQuizWords,
  quizOrder,
  shuffleDeterministic,
  shuffleRandom,
} from '../lib/quiz';
import { REVIEW_ID } from '../lib/sessions';
import { speakWord, stopSpeaking } from '../lib/tts';
import type {
  ActiveDeckSession,
  FsrsRating,
  StudyMode,
  VocaState,
  WordEntry,
  WordProgress,
} from '../types/voca';
import { StudyDone } from './StudyDone';
import { StudyHeader } from './StudyHeader';
import { WordNotes } from './WordNotes';
import { Button, IconButton, Segmented, StudyFrame } from './ui';

const QUIZ_SIZE = 20;
const CLOZE_SIZE = 15;
const MATCH_SIZE = 20;

interface QuizModesProps {
  session: ActiveDeckSession;
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onSwitchMode?: (mode: StudyMode) => void;
  onRateWord: (wordId: string, rating: FsrsRating) => void;
  onClose: () => void;
}

interface ModeProps {
  session: ActiveDeckSession;
  poolWords: WordEntry[];
  allWords: WordEntry[];
  state: VocaState;
  onSwitchMode?: (mode: StudyMode) => void;
  onRateWord: (wordId: string, rating: FsrsRating) => void;
  onClose: () => void;
  /** 새로 한 판을 시작할 때: 지난 판에 틀린 단어도 다시 맞히면 외운 것으로 센다 */
  onNewRun: () => void;
  /** 이 단어장에서 아직 퀴즈로 확인할 단어 수 */
  remaining: number;
  /** 끝난 화면에 보여 줄 '외운 단어 17/30' (복습에서는 '남은 복습') */
  tally: { label: string; value: string; tone: 'green' | 'accent' };
}

/** 정답 처리 뒤 자동으로 다음 문제로 넘어가기 (설정에서 켰을 때만) */
function useAutoAdvance(active: boolean, onAdvance: () => void) {
  const cbRef = useRef(onAdvance);
  cbRef.current = onAdvance;
  useEffect(() => {
    if (!active) return undefined;
    const t = window.setTimeout(() => cbRef.current(), 1000);
    return () => window.clearTimeout(t);
  }, [active]);
}

/** 숫자 1~4로 보기 고르기, Enter로 다음 */
function useChoiceKeys(
  enabled: boolean,
  count: number,
  answered: boolean,
  onPick: (i: number) => void,
  onNext: () => void,
) {
  const pickRef = useRef(onPick);
  const nextRef = useRef(onNext);
  pickRef.current = onPick;
  nextRef.current = onNext;
  useEffect(() => {
    if (!enabled) return undefined;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (!answered && /^[1-9]$/.test(e.key)) {
        const i = Number(e.key) - 1;
        if (i < count) {
          e.preventDefault();
          pickRef.current(i);
        }
      } else if (answered && e.key === 'Enter') {
        e.preventDefault();
        nextRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, count, answered]);
}

/** 위쪽 "3/20" 표시. 틀린 문제를 다시 풀 때는 "다시 1/2"로 바꿔서, 전체 문제 수가 늘어나 보이지 않게 한다 */
function progressOf(idx: number, base: number, queue: number) {
  const retry = idx >= base;
  return {
    retry,
    text: retry ? `다시 ${idx - base + 1}/${queue - base}` : `${idx + 1}/${base}`,
    ratio: retry ? (idx - base + 1) / Math.max(1, queue - base) : (idx + 1) / base,
    tone: retry ? ('accent' as const) : ('primary' as const),
  };
}

export const QuizModes: React.FC<QuizModesProps> = ({
  session,
  wordsMap,
  state,
  onSwitchMode,
  onRateWord,
  onClose,
}) => {
  const poolWords = useMemo(
    () => session.wordIds.map((id) => wordsMap[id]).filter((w): w is WordEntry => Boolean(w)),
    [session.wordIds, wordsMap],
  );
  const allWords = useMemo(() => Object.values(wordsMap), [wordsMap]);

  // 틀린 단어는 같은 세션 안에서 다시 출제되는데, 그때 맞혀도 '외움'으로 덮어쓰면
  // '모르는 단어' 목록에서 사라진다. 이번 판에서 한 번이라도 틀린 단어는 '모름' 기록을 유지한다.
  const missedRef = useRef<Set<string>>(new Set());
  const rateInSession = useCallback(
    (wordId: string, rating: FsrsRating) => {
      if (rating === 'again') {
        missedRef.current.add(wordId);
        onRateWord(wordId, 'again');
        return;
      }
      if (missedRef.current.has(wordId)) return;
      onRateWord(wordId, rating);
    },
    [onRateWord],
  );

  const onNewRun = useCallback(() => missedRef.current.clear(), []);

  const now = Date.now();
  const remaining = poolWords.filter((w) => needsQuiz(state.progress[w.id], now)).length;
  const learned = poolWords.filter((w) => isLearned(state.progress[w.id])).length;

  const props: ModeProps = {
    onNewRun,
    remaining,
    tally:
      session.id === REVIEW_ID
        ? { label: '남은 복습', value: `${remaining.toLocaleString()}개`, tone: remaining ? 'accent' : 'green' }
        : {
            label: '외운 단어',
            value: `${learned.toLocaleString()}/${poolWords.length.toLocaleString()}`,
            tone: 'green',
          },
    session,
    poolWords,
    allWords,
    state,
    onRateWord: rateInSession,
    onSwitchMode: onSwitchMode
      ? (m) => {
          stopSpeaking();
          onSwitchMode(m);
        }
      : undefined,
    onClose: () => {
      stopSpeaking();
      onClose();
    },
  };

  if (session.mode === 'match') return <MatchMode {...props} />;
  if (session.mode === 'cloze') return <ClozeMode {...props} />;
  return <ChoiceMode {...props} />;
};

type OptionState = 'idle' | 'correct' | 'wrong' | 'dim';

function optionState(i: number, selected: number | null, answerIdx: number): OptionState {
  if (selected === null) return 'idle';
  if (i === answerIdx) return 'correct';
  return i === selected ? 'wrong' : 'dim';
}

const OPTION_STYLE: Record<OptionState, string> = {
  idle: 'border-line bg-card text-ink active:bg-subtle',
  correct: 'border-green bg-green-soft text-green',
  wrong: 'border-accent bg-accent-soft text-accent',
  dim: 'border-line bg-card text-muted',
};

const Option: React.FC<{
  index: number;
  state: OptionState;
  english: boolean;
  onPick: () => void;
  children: React.ReactNode;
}> = ({ index, state, english, onPick, children }) => (
  <button
    type="button"
    disabled={state !== 'idle'}
    onClick={onPick}
    className={`flex min-h-[3.5rem] w-full items-center gap-3 rounded-2xl border px-4 py-2.5 text-left transition-colors ${OPTION_STYLE[state]} ${
      state === 'wrong' ? 'animate-shake' : ''
    }`}
  >
    <span className="w-4 shrink-0 text-center text-sm font-bold opacity-60" aria-hidden="true">
      {index + 1}
    </span>
    <span className={`min-w-0 flex-1 ${english ? 'headword text-[1.25rem]' : 'text-base leading-snug font-semibold'}`}>
      {children}
    </span>
    {state === 'correct' && <Check className="h-5 w-5 shrink-0" strokeWidth={2.6} aria-label="정답" />}
    {state === 'wrong' && <X className="h-5 w-5 shrink-0" strokeWidth={2.6} aria-label="고른 답" />}
  </button>
);

/** 문제 위, 보기 아래, 맨 밑 '다음' 버튼. 답을 고른 뒤에도 자리가 움직이지 않는다 */
const QuizLayout: React.FC<{
  answered: boolean;
  onNext: () => void;
  question: React.ReactNode;
  options: React.ReactNode;
}> = ({ answered, onNext, question, options }) => (
  <>
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-4">
      <div className="my-auto">{question}</div>
    </div>
    <div className="shrink-0 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {options}
      <div className="mt-3 h-[3.25rem]">
        {answered ? (
          <Button className="animate-fade-in w-full" onClick={onNext}>
            다음 <ArrowRight className="h-5 w-5" />
          </Button>
        ) : (
          <p className="flex h-full items-center justify-center text-sm text-muted">
            알맞은 답을 하나 골라 주세요
          </p>
        )}
      </div>
    </div>
  </>
);

/** 맞았는지와, 맞힌 단어를 언제 다시 물어볼지 */
const Verdict: React.FC<{ ok: boolean; progress?: WordProgress }> = ({ ok, progress }) => {
  const days = progress?.lastRating === 'good' ? progress.intervalDays : 0;
  return (
    <p role="status" className={`text-sm font-bold ${ok ? 'text-green' : 'text-accent'}`}>
      {ok ? `맞았어요${days >= 1 ? `. ${days}일 뒤에 다시 물어볼게요` : ''}` : '아쉬워요. 끝에서 한 번 더 나와요'}
    </p>
  );
};

const DONE_NOTE = '맞힌 단어는 3일, 7일, 14일 뒤로 점점 멀리, 틀린 단어는 10분 뒤부터 복습에 다시 나와요.';

/* ==================== 1) 4지선다 퀴즈 ==================== */
type QuizType = 'en-ko' | 'ko-en' | 'audio';
const QUIZ_TYPES = [
  ['en-ko', '영어 → 뜻'],
  ['ko-en', '뜻 → 영어'],
  ['audio', '듣고 뜻'],
] as const;

const ChoiceMode: React.FC<ModeProps> = ({
  session,
  poolWords,
  allWords,
  state,
  onSwitchMode,
  onRateWord,
  onClose,
  onNewRun,
  remaining,
  tally,
}) => {
  const [quizType, setQuizType] = useState<QuizType>('en-ko');
  const [runSeed, setRunSeed] = useState(newSeed);
  const [queue, setQueue] = useState<WordEntry[]>(() =>
    pickQuizWords(poolWords, state.progress, QUIZ_SIZE),
  );
  const [base, setBase] = useState(queue.length);
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [firstTryOk, setFirstTryOk] = useState(0);

  const cur = queue[idx];
  const finished = idx >= queue.length;
  const say = useCallback(
    (text: string) =>
      speakWord(text, { accent: state.settings.accent, rate: state.settings.speechRate }),
    [state.settings.accent, state.settings.speechRate],
  );

  useEffect(() => {
    if (cur && (quizType === 'audio' || (quizType === 'en-ko' && state.settings.autoSpeak))) {
      say(cur.word);
    }
    return () => stopSpeaking();
  }, [idx, cur, quizType, say, state.settings.autoSpeak]);

  const choices = useMemo(() => {
    if (!cur) return { list: [] as WordEntry[], answerIdx: 0 };
    const others = pickDistractors(cur, poolWords, allWords, `${runSeed}-${cur.id}-${idx}`);
    const list = shuffleDeterministic([cur, ...others], `${runSeed}-${cur.id}-opts-${idx}`);
    return { list, answerIdx: list.findIndex((w) => w.id === cur.id) };
  }, [cur, poolWords, allWords, idx, runSeed]);

  const answered = selected !== null;
  const goNextQuestion = () => {
    setSelected(null);
    setIdx((i) => i + 1);
  };
  useAutoAdvance(
    Boolean(state.settings.autoAdvance) && !finished && answered && selected === choices.answerIdx,
    goNextQuestion,
  );
  const pickRef = useRef<(i: number) => void>(() => {});
  useChoiceKeys(!finished, choices.list.length, answered, (i) => pickRef.current(i), goNextQuestion);

  const startRun = (onlyNeeded: boolean) => {
    const next = pickQuizWords(poolWords, state.progress, QUIZ_SIZE, onlyNeeded);
    onNewRun();
    setRunSeed(newSeed());
    setQueue(next);
    setBase(next.length);
    setIdx(0);
    setSelected(null);
    setCombo(0);
    setMaxCombo(0);
    setFirstTryOk(0);
  };

  if (finished) {
    const isReview = session.id === REVIEW_ID;
    return (
      <StudyDone
        session={session}
        headline={
          remaining > 0 ? '퀴즈를 다 풀었어요' : isReview ? '오늘 복습을 마쳤어요' : '모두 외웠어요'
        }
        note={DONE_NOTE}
        stats={[
          { label: '한 번에 맞힘', value: `${firstTryOk}/${base}` },
          { label: '최고 연속', value: `${maxCombo}개` },
          tally,
        ]}
        primary={
          remaining > 0
            ? { label: `남은 ${remaining.toLocaleString()}개 이어서 풀기`, onClick: () => startRun(true) }
            : undefined
        }
        secondary={
          remaining > 0 && onSwitchMode
            ? { label: '카드로 다시 보기', onClick: () => onSwitchMode('swipe') }
            : undefined
        }
        retryLabel="한 번 더 풀기"
        onSwitchMode={onSwitchMode}
        onRetry={remaining > 0 ? undefined : () => startRun(false)}
        onClose={onClose}
      />
    );
  }

  if (!cur) return null;
  const isOk = selected === choices.answerIdx;
  const pos = progressOf(idx, base, queue.length);

  const handlePick = (oi: number) => {
    if (selected !== null) return;
    setSelected(oi);
    const ok = oi === choices.answerIdx;
    onRateWord(cur.id, ok ? 'good' : 'again');
    if (ok) {
      if (!pos.retry) setFirstTryOk((n) => n + 1);
      const next = combo + 1;
      setCombo(next);
      setMaxCombo((m) => Math.max(m, next));
    } else {
      setCombo(0);
      setQueue((prev) => [...prev, cur]);
    }
  };
  pickRef.current = handlePick;

  return (
    <StudyFrame>
      <StudyHeader
        session={session}
        rightText={pos.text}
        progress={pos.ratio}
        progressTone={pos.tone}
        onSwitchMode={onSwitchMode}
        onClose={onClose}
      />

      <Segmented
        label="문제 종류"
        options={QUIZ_TYPES}
        value={quizType}
        onChange={(t) => {
          if (!answered) setQuizType(t);
        }}
        className={`mx-4 mt-3 shrink-0 ${answered ? 'opacity-50' : ''}`}
      />

      <QuizLayout
        answered={answered}
        onNext={goNextQuestion}
        question={
          <>
            {quizType === 'ko-en' && !answered ? (
              <h2 className="text-[1.75rem] leading-snug font-extrabold">
                {cleanOptionMeaning(cur.meaning, cur.word)}
              </h2>
            ) : quizType === 'audio' && !answered ? (
              <div className="flex flex-col items-center gap-4 text-center">
                <button
                  type="button"
                  aria-label="다시 듣기"
                  onClick={() => say(cur.word)}
                  className="flex h-20 w-20 items-center justify-center rounded-full bg-primary text-on-primary transition-transform active:scale-95"
                >
                  <Volume2 className="h-8 w-8" />
                </button>
                <p className="text-base font-semibold text-soft">듣고 뜻을 골라 주세요</p>
              </div>
            ) : (
              <>
                {answered && <Verdict ok={isOk} progress={state.progress[cur.id]} />}
                <div className="mt-1 flex items-center gap-1">
                  <h2 className={`headword ${cur.word.length > 13 ? 'text-[2rem]' : 'text-[2.625rem]'}`}>{cur.word}</h2>
                  <IconButton label={`${cur.word} 발음 듣기`} onClick={() => say(cur.word)} className="text-ink">
                    <Volume2 className="h-[1.375rem] w-[1.375rem]" />
                  </IconButton>
                </div>
                {!answered && cur.ipaUs && <p className="mt-1.5 text-[0.9375rem] text-muted">{cur.ipaUs}</p>}
              </>
            )}

            {answered && (
              <div className="animate-fade-in mt-2.5 space-y-2.5">
                <p className="text-lg leading-snug font-bold">
                  {cur.meaning}
                  <span className="ml-2 text-[0.8125rem] font-semibold text-muted">
                    {posLabel(cur.pos, { detail: true })}
                  </span>
                </p>
                {cur.notes && <WordNotes notes={cur.notes} />}
              </div>
            )}
          </>
        }
        options={
          <div className="space-y-2">
            {choices.list.map((opt, oi) => (
              <Option
                key={opt.id}
                index={oi}
                state={optionState(oi, selected, choices.answerIdx)}
                english={quizType === 'ko-en'}
                onPick={() => handlePick(oi)}
              >
                {quizType === 'ko-en' ? opt.word : cleanOptionMeaning(opt.meaning, opt.word)}
              </Option>
            ))}
          </div>
        }
      />
    </StudyFrame>
  );
};

/* ==================== 2) 예문 빈칸 ==================== */
interface ClozeItem {
  entry: WordEntry;
  before: string;
  after: string;
}

/** 받은 순서대로 예문에 빈칸을 낼 수 있는 단어를 골라, 문제 순서만 다시 섞는다 */
function buildClozeItems(words: WordEntry[]): ClozeItem[] {
  const out: ClozeItem[] = [];
  for (const w of words) {
    if (!w.example || w.word.includes(' ') || w.word.length < 3) continue;
    const re = new RegExp(`\\b${w.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const hit = re.exec(w.example);
    if (!hit) continue;
    out.push({
      entry: w,
      before: w.example.slice(0, hit.index),
      after: w.example.slice(hit.index + hit[0].length),
    });
    if (out.length >= CLOZE_SIZE) break;
  }
  return shuffleRandom(out);
}

const ClozeMode: React.FC<ModeProps> = ({
  session,
  poolWords,
  allWords,
  state,
  onSwitchMode,
  onRateWord,
  onClose,
  onNewRun,
  tally,
}) => {
  const [runSeed, setRunSeed] = useState(newSeed);
  // 푸는 동안 기록이 바뀌어도 문제는 그대로 두고, 새 판(runSeed)에서만 다시 고른다
  const progressRef = useRef(state.progress);
  progressRef.current = state.progress;
  const items = useMemo(
    () => buildClozeItems(quizOrder(poolWords, progressRef.current)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [poolWords, runSeed],
  );
  const [queue, setQueue] = useState(items);
  useEffect(() => {
    setQueue(items);
  }, [items]);
  const base = items.length;
  const [hintShown, setHintShown] = useState(false);
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [firstTryOk, setFirstTryOk] = useState(0);

  const cur = queue[idx];
  const finished = idx >= queue.length;

  const choices = useMemo(() => {
    if (!cur) return { list: [] as WordEntry[], answerIdx: 0 };
    const seed = `${runSeed}-${cur.entry.id}-cl-${idx}`;
    // 같은 품사끼리 보기를 만들어서 품사만 보고 답을 고를 수 없게 함
    const others = pickDistractors(cur.entry, poolWords, allWords, seed, { singleWordOnly: true });
    const list = shuffleDeterministic([cur.entry, ...others], `${seed}-o`);
    return { list, answerIdx: list.findIndex((w) => w.id === cur.entry.id) };
  }, [cur, poolWords, allWords, idx, runSeed]);

  const answered = selected !== null;
  const goNextQuestion = () => {
    setSelected(null);
    setHintShown(false);
    setIdx((i) => i + 1);
  };
  useAutoAdvance(
    Boolean(state.settings.autoAdvance) && !finished && answered && selected === choices.answerIdx,
    goNextQuestion,
  );
  const pickRef = useRef<(i: number) => void>(() => {});
  useChoiceKeys(
    base > 0 && !finished,
    choices.list.length,
    answered,
    (i) => pickRef.current(i),
    goNextQuestion,
  );

  if (!base) {
    return (
      <StudyFrame>
        <StudyHeader session={session} onSwitchMode={onSwitchMode} onClose={onClose} />
        <div className="flex flex-1 flex-col justify-center px-6">
          <h2 className="text-2xl leading-snug font-extrabold">빈칸으로 낼 예문이 없어요</h2>
          <p className="mt-2 text-[0.9375rem] text-soft">
            이 단어들은 예문 속 모양이 달라서 빈칸 문제를 만들 수 없어요. 카드나 퀴즈로 외워 보세요.
          </p>
          {onSwitchMode && (
            <Button className="mt-6" onClick={() => onSwitchMode('quiz')}>
              퀴즈로 풀기
            </Button>
          )}
        </div>
      </StudyFrame>
    );
  }

  if (finished) {
    return (
      <StudyDone
        session={session}
        headline="빈칸을 다 채웠어요"
        note={DONE_NOTE}
        stats={[
          { label: '한 번에 맞힘', value: `${firstTryOk}/${base}` },
          { label: '다시 푼 문제', value: `${queue.length - base}개` },
          tally,
        ]}
        retryLabel="새 문제로 다시"
        onSwitchMode={onSwitchMode}
        onRetry={() => {
          onNewRun();
          setRunSeed(newSeed());
          setIdx(0);
          setSelected(null);
          setHintShown(false);
          setFirstTryOk(0);
        }}
        onClose={onClose}
      />
    );
  }

  const isOk = selected === choices.answerIdx;
  const pos = progressOf(idx, base, queue.length);
  const blankColor = answered ? (isOk ? 'var(--green)' : 'var(--accent)') : 'var(--ink)';

  const handlePick = (oi: number) => {
    if (selected !== null) return;
    setSelected(oi);
    const ok = oi === choices.answerIdx;
    onRateWord(cur.entry.id, ok ? 'good' : 'again');
    if (ok) {
      if (!pos.retry) setFirstTryOk((n) => n + 1);
    } else {
      setQueue((prev) => [...prev, cur]);
    }
    speakWord(cur.entry.example, { accent: state.settings.accent, rate: state.settings.speechRate });
  };
  pickRef.current = handlePick;

  return (
    <StudyFrame>
      <StudyHeader
        session={session}
        rightText={pos.text}
        progress={pos.ratio}
        progressTone={pos.tone}
        onSwitchMode={onSwitchMode}
        onClose={onClose}
      />
      <QuizLayout
        answered={answered}
        onNext={goNextQuestion}
        question={
          <>
            {answered && <Verdict ok={isOk} progress={state.progress[cur.entry.id]} />}
            <p className="mt-1 text-[1.375rem] leading-[1.6] font-medium">
              {cur.before}
              <span
                className="mx-0.5 inline-block min-w-[5.5rem] border-b-2 px-1.5 text-center leading-tight font-bold"
                style={{ borderColor: blankColor, color: blankColor }}
              >
                {answered ? cur.entry.word : <span className="sr-only">빈칸</span>}
                {!answered && ' '}
              </span>
              {cur.after}
            </p>
            {answered ? (
              <div className="animate-fade-in mt-3 space-y-2.5">
                {cur.entry.exampleKo && (
                  <p className="text-[0.9375rem] leading-normal text-soft">{cur.entry.exampleKo}</p>
                )}
                <p className="text-base font-bold">
                  {cur.entry.word} <span className="font-semibold text-soft">{cur.entry.meaning}</span>
                </p>
              </div>
            ) : hintShown ? (
              <p className="animate-fade-in mt-4 text-base font-semibold text-soft">
                {cleanOptionMeaning(cur.entry.meaning, cur.entry.word)}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => setHintShown(true)}
                className="mt-2.5 -ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-[0.9375rem] font-semibold text-muted"
              >
                <Lightbulb className="h-[1.125rem] w-[1.125rem]" /> 뜻 힌트 보기
              </button>
            )}
          </>
        }
        options={
          <div className="space-y-2">
            {choices.list.map((opt, oi) => (
              <Option
                key={opt.id}
                index={oi}
                state={optionState(oi, selected, choices.answerIdx)}
                english
                onPick={() => handlePick(oi)}
              >
                {opt.word}
              </Option>
            ))}
          </div>
        }
      />
    </StudyFrame>
  );
};

/* ==================== 3) 짝맞추기 ==================== */
type Side = 'word' | 'meaning';

const MatchMode: React.FC<ModeProps> = ({
  session,
  poolWords,
  state,
  onSwitchMode,
  onRateWord,
  onClose,
  onNewRun,
  tally,
}) => {
  const [runSeed, setRunSeed] = useState(newSeed);
  const progressRef = useRef(state.progress);
  progressRef.current = state.progress;
  const rounds = useMemo(() => {
    const ordered = quizOrder(poolWords, progressRef.current);
    return buildMatchRounds([...shuffleRandom(ordered.slice(0, MATCH_SIZE)), ...ordered.slice(MATCH_SIZE)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolWords, runSeed]);
  const total = rounds.reduce((n, r) => n + r.length, 0);

  const [rIdx, setRIdx] = useState(0);
  const [picked, setPicked] = useState<{ side: Side; id: string } | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [wrong, setWrong] = useState<{ word: string; meaning: string } | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [startedAt, setStartedAt] = useState(() => Date.now());

  const done = rIdx >= rounds.length;
  const curRound = rounds[rIdx] ?? [];

  useEffect(() => {
    if (done) return undefined;
    const t = window.setInterval(() => setElapsedMs(Date.now() - startedAt), 200);
    return () => window.clearInterval(t);
  }, [done, startedAt]);

  const meanings = useMemo(
    () => shuffleDeterministic(rounds[rIdx] ?? [], `${runSeed}-m-${rIdx}`),
    [rounds, runSeed, rIdx],
  );

  if (done) {
    return (
      <StudyDone
        session={session}
        headline={total ? '짝을 다 맞췄어요' : '짝맞추기를 하려면 단어가 더 필요해요'}
        note={total ? DONE_NOTE : undefined}
        stats={[
          { label: '걸린 시간', value: `${(elapsedMs / 1000).toFixed(1)}초` },
          { label: '틀린 횟수', value: `${mistakes}번` },
          tally,
        ]}
        retryLabel="새 짝으로 다시"
        onSwitchMode={onSwitchMode}
        onRetry={() => {
          onNewRun();
          setRunSeed(newSeed());
          setStartedAt(Date.now());
          setElapsedMs(0);
          setRIdx(0);
          setMatched([]);
          setPicked(null);
          setMistakes(0);
        }}
        onClose={onClose}
      />
    );
  }

  const tap = (side: Side, w: WordEntry) => {
    if (wrong || matched.includes(w.id)) return;
    if (side === 'word') {
      speakWord(w.word, { accent: state.settings.accent, rate: state.settings.speechRate });
    }
    // 아직 하나도 안 골랐거나 같은 쪽을 다시 고른 경우
    if (!picked || picked.side === side) {
      setPicked({ side, id: w.id });
      return;
    }
    const wordId = side === 'word' ? w.id : picked.id;
    const meaningId = side === 'meaning' ? w.id : picked.id;
    setPicked(null);
    if (wordId === meaningId) {
      const next = [...matched, wordId];
      setMatched(next);
      onRateWord(wordId, 'good');
      if (next.length === curRound.length) {
        window.setTimeout(() => {
          setMatched([]);
          setRIdx((r) => r + 1);
        }, 350);
      }
    } else {
      setMistakes((m) => m + 1);
      setWrong({ word: wordId, meaning: meaningId });
      onRateWord(wordId, 'again');
      window.setTimeout(() => setWrong(null), 420);
    }
  };

  const tile = (side: Side, w: WordEntry) => {
    const isDone = matched.includes(w.id);
    const isPicked = picked?.side === side && picked.id === w.id;
    const isWrong = wrong?.[side] === w.id;
    return (
      <button
        key={w.id}
        type="button"
        disabled={isDone}
        aria-pressed={isPicked}
        onClick={() => tap(side, w)}
        className={`flex min-h-[5.25rem] w-full items-center rounded-2xl border px-3.5 py-2.5 text-left transition-colors ${
          isDone
            ? 'border-transparent bg-green-soft text-green opacity-55'
            : isWrong
              ? 'animate-shake border-accent bg-accent-soft text-accent'
              : isPicked
                ? 'border-primary bg-primary text-on-primary'
                : 'border-line bg-card text-ink active:bg-subtle'
        }`}
      >
        {side === 'word' ? (
          <span className="headword text-[1.25rem]">{w.word}</span>
        ) : (
          <span className="line-clamp-3 text-[0.9375rem] leading-snug font-semibold">
            {cleanOptionMeaning(w.meaning, w.word)}
          </span>
        )}
      </button>
    );
  };

  return (
    <StudyFrame>
      <StudyHeader
        session={session}
        rightText={`${Math.floor(elapsedMs / 1000)}초`}
        progress={(rounds.slice(0, rIdx).reduce((n, r) => n + r.length, 0) + matched.length) / total}
        onSwitchMode={onSwitchMode}
        onClose={onClose}
      />
      <div className="flex flex-1 flex-col justify-center overflow-y-auto px-4 py-6">
        <p className="mb-4 px-1 text-[0.9375rem] font-semibold text-muted">
          뜻이 맞는 것끼리 눌러 주세요 <span className="text-soft">{rIdx + 1}/{rounds.length}판</span>
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-2.5">{curRound.map((w) => tile('word', w))}</div>
          <div className="space-y-2.5">{meanings.map((w) => tile('meaning', w))}</div>
        </div>
      </div>
    </StudyFrame>
  );
};
