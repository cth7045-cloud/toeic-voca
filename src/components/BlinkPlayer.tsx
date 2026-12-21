import React, { useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Star,
  X,
} from 'lucide-react';
import { StudyHeader } from './StudyHeader';
import { WordNotes } from './WordNotes';
import { speakWord, stopSpeaking } from '../lib/tts';
import type {
  AccentCode,
  ActiveDeckSession,
  StudyMode,
  VocaSettings,
  VocaState,
  WordEntry,
  WordProgress,
} from '../types/voca';

interface BlinkPlayerProps {
  session: ActiveDeckSession;
  wordsMap: Record<string, WordEntry>;
  state: VocaState;
  onSwitchMode?: (mode: StudyMode) => void;
  onUpdateSettings: (patch: Partial<VocaSettings>) => void;
  onSetStatus: (wordId: string, status: WordProgress['status']) => void;
  onToggleStar: (wordId: string) => void;
  onClose?: () => void;
  standalone?: boolean;
}

export const BlinkPlayer: React.FC<BlinkPlayerProps> = ({
  session,
  wordsMap,
  state,
  onSwitchMode,
  onUpdateSettings,
  onSetStatus,
  onToggleStar,
  onClose,
  standalone = false,
}) => {
  const [order, setOrder] = useState<string[]>(() =>
    session.wordIds.filter((id) => Boolean(wordsMap[id])),
  );
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [phase, setPhase] = useState<'front' | 'reveal'>('front');
  const [loop, setLoop] = useState(true);
  const [shuffled, setShuffled] = useState(false);

  const runTokenRef = useRef(0);

  useEffect(() => {
    stopSpeaking();
    runTokenRef.current += 1;
    setOrder(session.wordIds.filter((id) => Boolean(wordsMap[id])));
    setIdx(0);
    setPlaying(false);
    setPhase('front');
    setShuffled(false);
  }, [session.id, session.wordIds, wordsMap]);

  useEffect(() => () => {
    runTokenRef.current += 1;
    stopSpeaking();
  }, []);

  const curId = order[idx];
  const word = curId ? wordsMap[curId] : undefined;

  useEffect(() => {
    if (!playing || !word) return;
    const token = ++runTokenRef.current;

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, ms);
      });

    const cycle = async () => {
      setPhase('front');
      if (state.settings.blinkDirection === 'en-ko') {
        await speakWord(word.word, {
          accent: state.settings.accent,
          rate: state.settings.speechRate,
        });
      }
      if (runTokenRef.current !== token) return;

      await sleep(state.settings.blinkPauseSec * 1000);
      if (runTokenRef.current !== token) return;

      setPhase('reveal');
      if (state.settings.blinkDirection === 'ko-en') {
        await speakWord(word.word, {
          accent: state.settings.accent,
          rate: state.settings.speechRate,
        });
      } else if (state.settings.blinkReadExample && word.example) {
        await speakWord(word.example, {
          accent: state.settings.accent,
          rate: state.settings.speechRate,
        });
      }
      if (runTokenRef.current !== token) return;

      await sleep(Math.max(1200, state.settings.blinkPauseSec * 900));
      if (runTokenRef.current !== token) return;

      if (idx + 1 < order.length) setIdx((i) => i + 1);
      else if (loop && order.length > 0) setIdx(0);
      else setPlaying(false);
    };

    cycle();
    return () => {
      runTokenRef.current += 1;
      stopSpeaking();
    };
  }, [
    playing,
    idx,
    word,
    order.length,
    loop,
    state.settings.accent,
    state.settings.speechRate,
    state.settings.blinkPauseSec,
    state.settings.blinkReadExample,
    state.settings.blinkDirection,
  ]);

  const handleToggleShuffle = () => {
    const base = session.wordIds.filter((id) => Boolean(wordsMap[id]));
    if (!shuffled) {
      const copy = [...base];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      setOrder(copy);
      setIdx(0);
      setShuffled(true);
    } else {
      setOrder(base);
      setIdx(0);
      setShuffled(false);
    }
  };

  if (!word) {
    return (
      <div className="px-6 py-20 text-center text-[13.5px] text-[var(--muted)]">
        재생할 단어가 없습니다.
      </div>
    );
  }

  const prog = state.progress[word.id];
  const isUnknown = prog?.status === 'unknown';
  const isStarred = Boolean(prog?.starred);
  const showEnglishFirst = state.settings.blinkDirection === 'en-ko';

  const body = (
    <div className="flex flex-1 flex-col justify-between px-5 pt-5 pb-8">
      {/* Braun-inspired 아카이브 스테이지 카드 */}
      <div className="index-card flex min-h-[340px] flex-1 flex-col justify-between p-6">
        <div className="font-mono-num flex items-center justify-between border-b border-[var(--line)] pb-3 text-[11px] text-[var(--muted)]">
          <span>
            {String(idx + 1).padStart(2, '0')} / {String(order.length).padStart(2, '0')} · {word.pos}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSetStatus(word.id, isUnknown ? 'learning' : 'unknown')}
              className="inline-flex items-center gap-0.5 font-semibold"
              style={{ color: isUnknown ? 'var(--accent)' : 'var(--muted)' }}
            >
              <X className="h-3.5 w-3.5" /> 모름
            </button>
            <button
              type="button"
              onClick={() => onToggleStar(word.id)}
              aria-label="별표"
              style={{ color: isStarred ? 'var(--amber)' : 'var(--muted)' }}
            >
              <Star className={`h-3.5 w-3.5 ${isStarred ? 'fill-current' : ''}`} />
            </button>
          </div>
        </div>

        <div className="my-auto py-6 text-left">
          <div className="mb-3 flex h-4 items-end gap-1">
            {playing && (
              <>
                <span className="eq-bar h-3 w-0.5 bg-[var(--accent)]" />
                <span className="eq-bar h-4 w-0.5 bg-[var(--ink)]" style={{ animationDelay: '0.15s' }} />
                <span className="eq-bar h-2.5 w-0.5 bg-[var(--accent)]" style={{ animationDelay: '0.3s' }} />
              </>
            )}
          </div>

          {showEnglishFirst ? (
            <>
              <h2 className="font-editorial text-[40px] font-semibold leading-[1.08] tracking-[-0.02em] text-[var(--ink)]">
                {word.word}
              </h2>
              <p className="font-mono-num mt-1.5 text-[12px] text-[var(--muted)]">
                {state.settings.accent === 'UK' && word.ipaUk ? `UK ${word.ipaUk}` : word.ipaUs}
              </p>
            </>
          ) : (
            <h2 className="text-[28px] font-bold leading-snug text-[var(--ink)]">{word.meaning}</h2>
          )}

          <div className="mt-6 min-h-[96px] border-t border-[var(--line)] pt-4">
            {phase === 'reveal' || !playing ? (
              <div className="animate-fade-up space-y-1.5">
                {showEnglishFirst ? (
                  <p className="text-[20px] font-bold text-[var(--ink)]">{word.meaning}</p>
                ) : (
                  <p className="font-editorial text-[28px] font-semibold text-[var(--ink)]">
                    {word.word}
                  </p>
                )}
                {word.notes && <WordNotes notes={word.notes} compact />}
                {word.example && (
                  <div className="pt-0.5">
                    <p className="font-editorial text-[14.5px] italic text-[var(--ink-soft)]">
                      “{word.example}”
                    </p>
                    {word.exampleKo && (
                      <p className="mt-0.5 text-[12px] text-[var(--muted)]">{word.exampleKo}</p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="font-mono-num pt-3 text-[11.5px] tracking-[0.06em] text-[var(--muted)]">
                RECALL WINDOW · {state.settings.blinkPauseSec}S
              </p>
            )}
          </div>
        </div>

        {/* Dieter Rams 스타일 미니멀 오디오 트랜스포트 */}
        <div className="flex items-center justify-between border-t border-[var(--line)] pt-4">
          <button
            type="button"
            onClick={handleToggleShuffle}
            aria-label="셔플"
            style={{ color: shuffled ? 'var(--accent)' : 'var(--muted)' }}
          >
            <Shuffle className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => {
                setPhase('front');
                setIdx((i) => (i > 0 ? i - 1 : order.length - 1));
              }}
              aria-label="이전 단어"
              className="text-[var(--ink)]"
            >
              <SkipBack className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? '일시 정지' : '깜빡이 자동 재생'}
              className="archival-btn flex h-13 w-13 items-center justify-center rounded-full bg-[var(--accent)] text-white"
            >
              {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setPhase('front');
                setIdx((i) => (i + 1) % order.length);
              }}
              aria-label="다음 단어"
              className="text-[var(--ink)]"
            >
              <SkipForward className="h-5 w-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setLoop((l) => !l)}
            aria-label="반복"
            style={{ color: loop ? 'var(--ink)' : 'var(--muted)' }}
          >
            <Repeat className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 하단 1줄 절제된 설정 스트립 */}
      <div className="font-mono-num mt-4 flex items-center justify-between border-t border-[var(--line)] pt-3 text-[11.5px]">
        <div className="flex items-center gap-2">
          {(['US', 'UK', 'AU'] as AccentCode[]).map((ac) => (
            <button
              key={ac}
              type="button"
              onClick={() => onUpdateSettings({ accent: ac })}
              className={`font-semibold ${
                state.settings.accent === ac ? 'text-[var(--accent)] underline underline-offset-4' : 'text-[var(--muted)]'
              }`}
            >
              {ac}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            const next = state.settings.blinkPauseSec === 1.0 ? 1.5 : state.settings.blinkPauseSec === 1.5 ? 2.5 : 1.0;
            onUpdateSettings({ blinkPauseSec: next });
          }}
          className="font-semibold text-[var(--ink-soft)]"
        >
          대기 {state.settings.blinkPauseSec}s
        </button>

        <button
          type="button"
          onClick={() =>
            onUpdateSettings({ blinkDirection: showEnglishFirst ? 'ko-en' : 'en-ko' })
          }
          className="font-semibold text-[var(--ink-soft)]"
        >
          {showEnglishFirst ? '영→한' : '한→영'}
        </button>

        <button
          type="button"
          onClick={() => onUpdateSettings({ blinkReadExample: !state.settings.blinkReadExample })}
          className="font-semibold"
          style={{ color: state.settings.blinkReadExample ? 'var(--accent)' : 'var(--muted)' }}
        >
          예문 {state.settings.blinkReadExample ? 'ON' : 'OFF'}
        </button>
      </div>
    </div>
  );

  if (standalone) {
    return <div className="flex flex-col pb-20">{body}</div>;
  }

  return (
    <div className="fixed inset-0 z-50 mx-auto flex max-w-[440px] flex-col border-x border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]">
      <StudyHeader
        session={session}
        rightText="AUDIO"
        onSwitchMode={(m) => {
          setPlaying(false);
          stopSpeaking();
          onSwitchMode?.(m);
        }}
        onClose={() => {
          setPlaying(false);
          stopSpeaking();
          onClose?.();
        }}
      />
      {body}
    </div>
  );
};
