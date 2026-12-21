import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Headphones, RotateCcw, Volume2 } from 'lucide-react';
import { StudyHeader } from './StudyHeader';
import { WordNotes } from './WordNotes';
import { speakWord, stopSpeaking } from '../lib/tts';
import type {
  ActiveDeckSession,
  FsrsRating,
  StudyMode,
  VocaState,
  WordEntry,
} from '../types/voca';

interface QuizModesProps {
  session: ActiveDeckSession;
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onSwitchMode?: (mode: StudyMode) => void;
  onRateWord: (wordId: string, rating: FsrsRating) => void;
  onClose: () => void;
}

function shuffleDeterministic<T>(arr: T[], seedKey: string): T[] {
  const copy = [...arr];
  let seed = 0;
  for (let i = 0; i < seedKey.length; i++) {
    seed = (seed * 31 + seedKey.charCodeAt(i)) >>> 0;
  }
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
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

  const fallbackPool = useMemo(
    () => (poolWords.length >= 6 ? poolWords : Object.values(wordsMap).slice(0, 60)),
    [poolWords, wordsMap],
  );

  // 틀린 단어는 같은 세션 안에서 다시 출제되는데, 그때 맞혀도 '외움'으로 덮어쓰면
  // '모르는 단어' 목록에서 사라진다. 이번 세션에서 한 번이라도 틀린 단어는 '모름' 기록을 유지한다.
  const missedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    missedRef.current = new Set();
  }, [session.id]);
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

  if (session.mode === 'match') {
    return (
      <SpeedMatchMode
        session={session}
        poolWords={poolWords}
        state={state}
        onSwitchMode={onSwitchMode}
        onRateWord={rateInSession}
        onClose={onClose}
      />
    );
  }
  if (session.mode === 'cloze') {
    return (
      <ClozeContextMode
        session={session}
        poolWords={poolWords}
        fallbackPool={fallbackPool}
        state={state}
        onSwitchMode={onSwitchMode}
        onRateWord={rateInSession}
        onClose={onClose}
      />
    );
  }
  return (
    <SpeedQuizMode
      session={session}
      poolWords={poolWords}
      fallbackPool={fallbackPool}
      state={state}
      onSwitchMode={onSwitchMode}
      onRateWord={rateInSession}
      onClose={onClose}
    />
  );
};

/* ==================== 1) 1초 퀴즈 ==================== */
const SpeedQuizMode: React.FC<{
  session: ActiveDeckSession;
  poolWords: WordEntry[];
  fallbackPool: WordEntry[];
  state: VocaState;
  onSwitchMode?: (mode: StudyMode) => void;
  onRateWord: (wordId: string, rating: FsrsRating) => void;
  onClose: () => void;
}> = ({ session, poolWords, fallbackPool, state, onSwitchMode, onRateWord, onClose }) => {
  const [quizType, setQuizType] = useState<'en-ko' | 'ko-en' | 'audio'>('en-ko');
  const [queue, setQueue] = useState<WordEntry[]>(() => poolWords.slice(0, 20));
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCnt, setCorrectCnt] = useState(0);
  const [totalAnswered, setTotalAnswered] = useState(0);

  const cur = queue[idx];
  const finished = idx >= queue.length;

  useEffect(() => {
    setSelected(null);
    if (cur && (quizType === 'audio' || (quizType === 'en-ko' && state.settings.autoSpeak))) {
      speakWord(cur.word, { accent: state.settings.accent, rate: state.settings.speechRate });
    }
    return () => stopSpeaking();
  }, [idx, cur, quizType, state.settings.accent, state.settings.speechRate, state.settings.autoSpeak]);

  const choices = useMemo(() => {
    if (!cur) return { list: [] as WordEntry[], answerIdx: 0 };
    const others = shuffleDeterministic(
      fallbackPool.filter((w) => w.id !== cur.id && w.meaning !== cur.meaning),
      `${cur.id}-${idx}-${quizType}`,
    ).slice(0, 3);
    const combined = shuffleDeterministic([cur, ...others], `${cur.id}-opts-${idx}`);
    return { list: combined, answerIdx: combined.findIndex((w) => w.id === cur.id) };
  }, [cur, fallbackPool, idx, quizType]);

  if (finished) {
    const acc = totalAnswered ? Math.round((correctCnt / totalAnswered) * 100) : 100;
    return (
      <EditorialDone
        session={session}
        headline="Quiz finished."
        aLabel="정확도"
        aVal={`${acc}%`}
        bLabel="최고 콤보"
        bVal={`${maxCombo}`}
        onSwitchMode={onSwitchMode}
        onRetry={() => {
          setQueue(poolWords.slice(0, 20));
          setIdx(0);
          setCombo(0);
          setMaxCombo(0);
          setCorrectCnt(0);
          setTotalAnswered(0);
        }}
        onClose={onClose}
      />
    );
  }

  if (!cur) return null;
  const isOk = selected === choices.answerIdx;

  const handlePick = (oi: number) => {
    if (selected !== null) return;
    setSelected(oi);
    const ok = oi === choices.answerIdx;
    setTotalAnswered((n) => n + 1);
    onRateWord(cur.id, ok ? 'good' : 'again');
    if (ok) {
      setCorrectCnt((n) => n + 1);
      setCombo((c) => {
        const nxt = c + 1;
        setMaxCombo((m) => Math.max(m, nxt));
        return nxt;
      });
    } else {
      setCombo(0);
      setQueue((prev) => [...prev, cur]);
    }
  };

  return (
    <div className="fixed inset-0 z-50 mx-auto flex max-w-[440px] flex-col border-x border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]">
      <StudyHeader
        session={session}
        rightText={`${String(idx + 1).padStart(2, '0')} / ${String(queue.length).padStart(2, '0')}`}
        onSwitchMode={(m) => {
          stopSpeaking();
          onSwitchMode?.(m);
        }}
        onClose={() => {
          stopSpeaking();
          onClose();
        }}
      />

      <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-2.5 text-[12px]">
        <div className="flex gap-4">
          {(
            [
              ['en-ko', '영→한'],
              ['ko-en', '한→영'],
              ['audio', '듣기'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setQuizType(k)}
              className={`font-bold ${
                quizType === k ? 'text-[var(--accent)] underline underline-offset-4' : 'text-[var(--muted)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        {combo >= 2 && (
          <span className="font-mono-num text-[11.5px] font-semibold text-[var(--accent)]">
            {combo} STREAK
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-5 pt-6 pb-40">
        <div className="border-b border-[var(--line-strong)] pb-6">
          <span className="font-mono-num text-[11px] text-[var(--muted)]">{cur.pos}</span>

          {quizType === 'en-ko' && (
            <>
              <h2 className="font-editorial mt-2 text-[40px] font-semibold leading-tight tracking-[-0.02em] text-[var(--ink)]">
                {cur.word}
              </h2>
              <div className="mt-2.5 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    speakWord(cur.word, { accent: state.settings.accent, rate: state.settings.speechRate })
                  }
                  className="inline-flex items-center gap-1 text-[12px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  <Volume2 className="h-4 w-4" /> 발음
                </button>
                <span className="font-mono-num text-[12px] text-[var(--muted)]">{cur.ipaUs}</span>
              </div>
            </>
          )}

          {quizType === 'ko-en' && (
            <h2 className="mt-3 text-[26px] font-bold leading-snug text-[var(--ink)]">
              {cur.meaning}
            </h2>
          )}

          {quizType === 'audio' && (
            <div className="flex items-center gap-4 pt-3">
              <button
                type="button"
                onClick={() =>
                  speakWord(cur.word, { accent: state.settings.accent, rate: state.settings.speechRate })
                }
                className="archival-btn flex h-13 w-13 items-center justify-center rounded-full bg-[var(--accent)] text-white"
              >
                <Headphones className="h-5 w-5" />
              </button>
              <div>
                <p className="text-[14px] font-bold text-[var(--ink)]">소리를 듣고 뜻을 고르세요</p>
                {selected !== null && (
                  <p className="font-editorial mt-0.5 text-[22px] font-semibold text-[var(--accent)]">
                    {cur.word}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="divide-y divide-[var(--line)] border-b border-[var(--line)]">
          {choices.list.map((opt, oi) => {
            const isAns = oi === choices.answerIdx;
            const isSel = selected === oi;
            let bg = 'transparent';
            let fg = 'var(--ink)';
            if (selected !== null && isAns) {
              bg = 'var(--olive-soft)';
              fg = 'var(--olive)';
            } else if (selected !== null && isSel && !isAns) {
              bg = 'var(--accent-soft)';
              fg = 'var(--accent)';
            }
            return (
              <button
                key={opt.id}
                type="button"
                disabled={selected !== null}
                onClick={() => handlePick(oi)}
                style={{ backgroundColor: bg, color: fg }}
                className="flex w-full items-baseline gap-4 px-2 py-4 text-left transition-colors hover:bg-[var(--subtle)]/60"
              >
                <span className="font-mono-num text-[11.5px] text-[var(--muted)]">
                  0{oi + 1}
                </span>
                <span className={`${quizType === 'ko-en' ? 'font-editorial text-[21px]' : 'text-[15.5px]'} font-bold`}>
                  {quizType === 'ko-en' ? opt.word : opt.meaning}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {selected !== null && (
        <div
          className="animate-fade-up fixed right-0 bottom-0 left-0 mx-auto max-w-[440px] border-t-2 px-5 pt-4 pb-5"
          style={{
            backgroundColor: 'var(--card)',
            borderColor: isOk ? 'var(--olive)' : 'var(--accent)',
          }}
        >
          <p
            className="font-mono-num text-[11.5px] font-semibold tracking-[0.08em]"
            style={{ color: isOk ? 'var(--olive)' : 'var(--accent)' }}
          >
            {isOk ? 'CORRECT' : 'RETRY QUEUED'}
          </p>
          <p className="mt-1 text-[14px] font-bold text-[var(--ink)]">
            {cur.word} — {cur.meaning}
          </p>
          {cur.notes && (
            <div className="mt-1.5">
              <WordNotes notes={cur.notes} compact />
            </div>
          )}
          <button
            type="button"
            onClick={() => setIdx((i) => i + 1)}
            className="archival-btn mt-3.5 w-full bg-[var(--ink)] py-3 text-[14px] font-bold text-[var(--paper)]"
          >
            다음 단어
          </button>
        </div>
      )}
    </div>
  );
};

/* ==================== 2) 예문 빈칸 (Cloze) ==================== */
const ClozeContextMode: React.FC<{
  session: ActiveDeckSession;
  poolWords: WordEntry[];
  fallbackPool: WordEntry[];
  state: VocaState;
  onSwitchMode?: (mode: StudyMode) => void;
  onRateWord: (wordId: string, rating: FsrsRating) => void;
  onClose: () => void;
}> = ({ session, poolWords, fallbackPool, state, onSwitchMode, onRateWord, onClose }) => {
  const clozeItems = useMemo(() => {
    const valid: { entry: WordEntry; blanked: string }[] = [];
    for (const w of poolWords) {
      if (!w.example || w.word.includes(' ') || w.word.length < 3) continue;
      const re = new RegExp(`\\b${w.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (!re.test(w.example)) continue;
      valid.push({ entry: w, blanked: w.example.replace(re, '_____') });
      if (valid.length >= 15) break;
    }
    return valid;
  }, [poolWords]);

  const [queue, setQueue] = useState(clozeItems);
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [correctCnt, setCorrectCnt] = useState(0);
  const [totalAnswered, setTotalAnswered] = useState(0);

  const cur = queue[idx];
  const finished = idx >= queue.length;

  const choices = useMemo(() => {
    if (!cur) return { list: [] as WordEntry[], answerIdx: 0 };
    const others = shuffleDeterministic(
      fallbackPool.filter((w) => w.id !== cur.entry.id && !w.word.includes(' ')),
      `${cur.entry.id}-cl-${idx}`,
    ).slice(0, 3);
    const combined = shuffleDeterministic([cur.entry, ...others], `${cur.entry.id}-cl-o-${idx}`);
    return { list: combined, answerIdx: combined.findIndex((w) => w.id === cur.entry.id) };
  }, [cur, fallbackPool, idx]);

  if (!clozeItems.length || finished) {
    const acc = totalAnswered ? Math.round((correctCnt / totalAnswered) * 100) : 100;
    return (
      <EditorialDone
        session={session}
        headline={clozeItems.length ? 'Context mastered.' : 'No cloze items.'}
        aLabel="정확도"
        aVal={`${acc}%`}
        bLabel="문장 수"
        bVal={`${clozeItems.length}`}
        onSwitchMode={onSwitchMode}
        onRetry={() => {
          setQueue(clozeItems);
          setIdx(0);
          setSelected(null);
          setCorrectCnt(0);
          setTotalAnswered(0);
        }}
        onClose={onClose}
      />
    );
  }

  const isOk = selected === choices.answerIdx;
  const filledWord = selected !== null ? choices.list[selected]?.word : null;
  const parts = cur.blanked.split('_____');

  const handlePick = (oi: number) => {
    if (selected !== null) return;
    setSelected(oi);
    const ok = oi === choices.answerIdx;
    setTotalAnswered((n) => n + 1);
    onRateWord(cur.entry.id, ok ? 'good' : 'again');
    if (ok) setCorrectCnt((n) => n + 1);
    else setQueue((prev) => [...prev, cur]);
    speakWord(cur.entry.example, { accent: state.settings.accent, rate: state.settings.speechRate });
  };

  return (
    <div className="fixed inset-0 z-50 mx-auto flex max-w-[440px] flex-col border-x border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]">
      <StudyHeader
        session={session}
        rightText={`${String(idx + 1).padStart(2, '0')} / ${String(queue.length).padStart(2, '0')}`}
        onSwitchMode={(m) => {
          stopSpeaking();
          onSwitchMode?.(m);
        }}
        onClose={() => {
          stopSpeaking();
          onClose();
        }}
      />

      <div className="flex-1 overflow-y-auto px-5 pt-7 pb-40">
        <span className="font-mono-num text-[11.5px] font-semibold text-[var(--accent)]">
          HINT · {cur.entry.meaning} {cur.entry.pos}
        </span>

        <p className="font-editorial mt-4 border-b border-[var(--line-strong)] pb-6 text-[24px] leading-relaxed text-[var(--ink)]">
          {parts[0]}
          <span
            className="mx-1 inline-block min-w-[78px] border-b-2 px-2 text-center font-semibold"
            style={{
              borderColor:
                selected === null
                  ? 'var(--accent)'
                  : isOk
                    ? 'var(--olive)'
                    : 'var(--accent)',
              color:
                selected === null
                  ? 'var(--muted)'
                  : isOk
                    ? 'var(--olive)'
                    : 'var(--accent)',
            }}
          >
            {filledWord || '_____'}
          </span>
          {parts[1]}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          {choices.list.map((opt, oi) => {
            const isAns = oi === choices.answerIdx;
            const isSel = selected === oi;
            let bg = 'var(--card)';
            let fg = 'var(--ink)';
            if (selected !== null && isAns) {
              bg = 'var(--olive-soft)';
              fg = 'var(--olive)';
            } else if (selected !== null && isSel && !isAns) {
              bg = 'var(--accent-soft)';
              fg = 'var(--accent)';
            }
            return (
              <button
                key={opt.id}
                type="button"
                disabled={selected !== null}
                onClick={() => handlePick(oi)}
                style={{ backgroundColor: bg, color: fg }}
                className="archival-btn font-editorial py-3.5 text-[19px] font-semibold"
              >
                {opt.word}
              </button>
            );
          })}
        </div>
      </div>

      {selected !== null && (
        <div
          className="animate-fade-up fixed right-0 bottom-0 left-0 mx-auto max-w-[440px] border-t-2 px-5 pt-4 pb-5"
          style={{
            backgroundColor: 'var(--card)',
            borderColor: isOk ? 'var(--olive)' : 'var(--accent)',
          }}
        >
          <p
            className="font-mono-num text-[11.5px] font-semibold"
            style={{ color: isOk ? 'var(--olive)' : 'var(--accent)' }}
          >
            {isOk ? 'CORRECT' : `ANSWER · ${cur.entry.word}`}
          </p>
          {cur.entry.exampleKo && (
            <p className="mt-1 text-[13px] font-medium text-[var(--ink)]">{cur.entry.exampleKo}</p>
          )}
          {cur.entry.notes && (
            <div className="mt-1">
              <WordNotes notes={cur.entry.notes} compact />
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setSelected(null);
              setIdx((i) => i + 1);
            }}
            className="archival-btn mt-3.5 w-full bg-[var(--ink)] py-3 text-[14px] font-bold text-[var(--paper)]"
          >
            계속하기
          </button>
        </div>
      )}
    </div>
  );
};

/* ==================== 3) 4쌍 짝맞추기 ==================== */
const SpeedMatchMode: React.FC<{
  session: ActiveDeckSession;
  poolWords: WordEntry[];
  state: VocaState;
  onSwitchMode?: (mode: StudyMode) => void;
  onRateWord: (wordId: string, rating: FsrsRating) => void;
  onClose: () => void;
}> = ({ session, poolWords, state, onSwitchMode, onRateWord, onClose }) => {
  const rounds = useMemo(() => {
    const out: WordEntry[][] = [];
    for (let i = 0; i < Math.min(poolWords.length, 20); i += 4) {
      const slice = poolWords.slice(i, i + 4);
      if (slice.length >= 2) out.push(slice);
    }
    return out;
  }, [poolWords]);

  const [rIdx, setRIdx] = useState(0);
  const [leftSel, setLeftSel] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [errPair, setErrPair] = useState<[string, string] | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [startedAt] = useState(() => Date.now());

  const done = rIdx >= rounds.length;
  const curRound = rounds[rIdx] ?? [];

  useEffect(() => {
    if (done) return;
    const t = window.setInterval(() => setElapsedMs(Date.now() - startedAt), 100);
    return () => window.clearInterval(t);
  }, [done, startedAt]);

  const rightList = useMemo(
    () => shuffleDeterministic(curRound, `${session.id}-m-${rIdx}`),
    [curRound, session.id, rIdx],
  );

  if (done) {
    return (
      <EditorialDone
        session={session}
        headline="Matched."
        aLabel="소요 시간"
        aVal={`${(elapsedMs / 1000).toFixed(1)}s`}
        bLabel="실수"
        bVal={`${mistakes}`}
        onSwitchMode={onSwitchMode}
        onRetry={() => {
          setRIdx(0);
          setMatched([]);
          setMistakes(0);
        }}
        onClose={onClose}
      />
    );
  }

  const handleRightTap = (id: string) => {
    if (!leftSel || matched.includes(id)) return;
    if (leftSel === id) {
      const next = [...matched, id];
      setMatched(next);
      setLeftSel(null);
      onRateWord(id, 'good');
      if (next.length === curRound.length) {
        window.setTimeout(() => {
          setMatched([]);
          setLeftSel(null);
          setRIdx((r) => r + 1);
        }, 300);
      }
    } else {
      setMistakes((m) => m + 1);
      setErrPair([leftSel, id]);
      onRateWord(leftSel, 'again');
      window.setTimeout(() => {
        setErrPair(null);
        setLeftSel(null);
      }, 340);
    }
  };

  return (
    <div className="fixed inset-0 z-50 mx-auto flex max-w-[440px] flex-col border-x border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]">
      <StudyHeader
        session={session}
        rightText={`${(elapsedMs / 1000).toFixed(1)}s · R${rIdx + 1}/${rounds.length}`}
        onSwitchMode={onSwitchMode}
        onClose={onClose}
      />

      <div className="my-auto grid grid-cols-2 gap-3 px-5 py-6">
        <div className="space-y-2.5">
          {curRound.map((w) => {
            const isDone = matched.includes(w.id);
            const isSel = leftSel === w.id;
            const isErr = errPair?.[0] === w.id;
            return (
              <button
                key={w.id}
                type="button"
                disabled={isDone}
                onClick={() => {
                  setLeftSel(w.id);
                  speakWord(w.word, { accent: state.settings.accent, rate: state.settings.speechRate });
                }}
                style={{
                  backgroundColor: isDone
                    ? 'var(--olive-soft)'
                    : isErr
                      ? 'var(--accent-soft)'
                      : isSel
                        ? 'var(--ink)'
                        : 'var(--card)',
                  color: isDone
                    ? 'var(--olive)'
                    : isErr
                      ? 'var(--accent)'
                      : isSel
                        ? 'var(--paper)'
                        : 'var(--ink)',
                  borderColor: isSel ? 'var(--ink)' : 'var(--line-strong)',
                }}
                className={`flex min-h-[76px] w-full flex-col items-start justify-center border px-3.5 py-2 text-left transition-colors ${
                  isDone ? 'opacity-40' : ''
                } ${isErr ? 'animate-shake' : ''}`}
              >
                <span className="font-editorial text-[19px] font-semibold leading-tight">
                  {w.word}
                </span>
                <span className="font-mono-num mt-0.5 text-[10px] opacity-65">{w.pos}</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          {rightList.map((w) => {
            const isDone = matched.includes(w.id);
            const isErr = errPair?.[1] === w.id;
            return (
              <button
                key={w.id}
                type="button"
                disabled={isDone}
                onClick={() => handleRightTap(w.id)}
                style={{
                  backgroundColor: isDone
                    ? 'var(--olive-soft)'
                    : isErr
                      ? 'var(--accent-soft)'
                      : 'var(--card)',
                  color: isDone ? 'var(--olive)' : isErr ? 'var(--accent)' : 'var(--ink)',
                  borderColor: 'var(--line-strong)',
                }}
                className={`flex min-h-[76px] w-full items-center justify-center border px-3 py-2 text-center text-[13.5px] font-semibold leading-snug transition-colors ${
                  isDone ? 'opacity-40' : ''
                } ${isErr ? 'animate-shake' : ''}`}
              >
                {w.meaning}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const EditorialDone: React.FC<{
  session: ActiveDeckSession;
  headline: string;
  aLabel: string;
  aVal: string;
  bLabel: string;
  bVal: string;
  onSwitchMode?: (mode: StudyMode) => void;
  onRetry: () => void;
  onClose: () => void;
}> = ({ session, headline, aLabel, aVal, bLabel, bVal, onSwitchMode, onRetry, onClose }) => (
  <div className="fixed inset-0 z-50 mx-auto flex max-w-[440px] flex-col border-x border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]">
    <StudyHeader session={session} rightText="DONE" onSwitchMode={onSwitchMode} onClose={onClose} />
    <div className="flex flex-1 flex-col items-start justify-center px-7">
      <span className="font-mono-num text-[11px] tracking-[0.15em] text-[var(--accent)]">
        COMPLETE
      </span>
      <h2 className="font-editorial mt-2 text-[36px] font-semibold text-[var(--ink)]">{headline}</h2>
      <p className="mt-1 text-[13px] text-[var(--muted)]">{session.title}</p>
      <div className="mt-8 grid w-full grid-cols-2 border-y border-[var(--line-strong)] py-4">
        <div>
          <div className="font-mono-num text-[26px] font-semibold text-[var(--ink)]">{aVal}</div>
          <div className="text-[11.5px] text-[var(--muted)]">{aLabel}</div>
        </div>
        <div className="border-l border-[var(--line)] pl-5">
          <div className="font-mono-num text-[26px] font-semibold text-[var(--accent)]">{bVal}</div>
          <div className="text-[11.5px] text-[var(--muted)]">{bLabel}</div>
        </div>
      </div>
      <div className="mt-8 flex w-full gap-3">
        <button
          type="button"
          onClick={onRetry}
          className="archival-btn inline-flex flex-1 items-center justify-center gap-1.5 bg-[var(--card)] py-3 text-[13.5px] font-bold text-[var(--ink)]"
        >
          <RotateCcw className="h-3.5 w-3.5" /> 다시 풀기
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
);
