import { useCallback, useEffect, useState } from 'react';
import { createWordProgress, reviewWordFsrs } from '../lib/fsrs';
import type { FsrsRating, VocaSettings, VocaState, WordProgress } from '../types/voca';

const STORAGE_KEY = 'toeic_voca_studio_v1';

function dayStr(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const todayStr = (): string => dayStr(Date.now());
const yesterdayStr = (): string => dayStr(Date.now() - 24 * 60 * 60 * 1000);

/** 화면에 보여 줄 오늘 학습 수와 연속 일수. 날짜가 바뀌었거나 하루를 건너뛰면 0으로 본다. */
export function dailyStats(state: VocaState, now: number): { today: number; streak: number } {
  const t = dayStr(now);
  const y = dayStr(now - 24 * 60 * 60 * 1000);
  return {
    today: state.todayDate === t ? state.todayCount : 0,
    streak: state.lastStudyDate === t || state.lastStudyDate === y ? state.streak : 0,
  };
}

function defaultState(): VocaState {
  return {
    todayDate: todayStr(),
    todayCount: 0,
    todayWordIds: [],
    streak: 0,
    lastStudyDate: null,
    totalReviews: 0,
    progress: {},
    settings: {
      darkMode: false,
      accent: 'US',
      speechRate: 1.0,
      autoSpeak: true,
      dailyGoalWords: 30,
      blinkPauseSec: 1.5,
      blinkReadExample: false,
      blinkDirection: 'en-ko',
      autoAdvance: false,
      cardMask: 'meaning',
    },
    selectedSectionId: 'foundation',
    selectedVolumeCode: 'V01',
  };
}

function loadState(): VocaState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as Partial<VocaState>;
    const base = defaultState();
    const today = todayStr();
    return {
      ...base,
      ...parsed,
      todayDate: today,
      todayCount: parsed.todayDate === today ? parsed.todayCount ?? 0 : 0,
      todayWordIds: parsed.todayDate === today ? parsed.todayWordIds ?? [] : [],
      progress: parsed.progress ?? {},
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return defaultState();
  }
}

/** 오늘 처음 공부한 단어만 '오늘 학습' 수에 더한다 */
function bumpToday(prev: VocaState, wordId: string): Pick<VocaState, 'todayDate' | 'todayCount' | 'todayWordIds'> {
  const t = todayStr();
  const sameDay = prev.todayDate === t;
  const ids = sameDay ? prev.todayWordIds ?? [] : [];
  if (ids.includes(wordId)) {
    return { todayDate: t, todayCount: sameDay ? prev.todayCount : ids.length, todayWordIds: ids };
  }
  const nextIds = [...ids, wordId];
  return { todayDate: t, todayCount: nextIds.length, todayWordIds: nextIds };
}

/** 백업 파일에서 읽은 기록이 이 앱의 기록 형식인지 대략 확인 */
export function isValidBackup(x: unknown): x is Partial<VocaState> {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return typeof o.progress === 'object' && o.progress !== null && typeof o.settings === 'object';
}

function bumpStreak(prev: VocaState): Pick<VocaState, 'streak' | 'lastStudyDate'> {
  const t = todayStr();
  if (prev.lastStudyDate === t) {
    return { streak: Math.max(1, prev.streak), lastStudyDate: t };
  }
  if (prev.lastStudyDate === yesterdayStr()) {
    return { streak: prev.streak + 1, lastStudyDate: t };
  }
  return { streak: 1, lastStudyDate: t };
}

export function useVocaStore() {
  const [state, setState] = useState<VocaState>(() => loadState());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage error
    }
  }, [state]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', state.settings.darkMode);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', state.settings.darkMode ? '#0F1311' : '#EDEFEC');
    }
  }, [state.settings.darkMode]);

  const updateSettings = useCallback((patch: Partial<VocaSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const selectVolume = useCallback((sectionId: string, volumeCode: string) => {
    setState((prev) => ({
      ...prev,
      selectedSectionId: sectionId,
      selectedVolumeCode: volumeCode,
    }));
  }, []);

  const rateWord = useCallback((wordId: string, rating: FsrsRating) => {
    setState((prev) => {
      const now = Date.now();
      const updated = reviewWordFsrs(prev.progress[wordId], wordId, rating, now);
      const streakPatch = bumpStreak(prev);
      return {
        ...prev,
        ...streakPatch,
        ...bumpToday(prev, wordId),
        totalReviews: prev.totalReviews + 1,
        progress: {
          ...prev.progress,
          [wordId]: updated,
        },
      };
    });
  }, []);

  const setQuickStatus = useCallback((wordId: string, status: WordProgress['status']) => {
    setState((prev) => {
      const now = Date.now();
      const existing = prev.progress[wordId] ?? createWordProgress(wordId, now);
      const next: WordProgress =
        status === 'mastered'
          ? {
              ...existing,
              status: 'mastered',
              reps: Math.max(3, existing.reps),
              intervalDays: Math.max(7, existing.intervalDays),
              stability: Math.max(7, existing.stability),
              dueAt: now + 7 * 24 * 60 * 60 * 1000,
              lastReviewedAt: now,
              lastRating: 'good',
            }
          : status === 'unknown'
            ? {
                ...existing,
                status: 'unknown',
                reps: 0,
                lapses: existing.lapses + 1,
                intervalDays: 0,
                dueAt: now,
                lastReviewedAt: now,
                lastRating: 'again',
              }
            : {
                ...existing,
                status: 'learning',
                dueAt: now + 24 * 60 * 60 * 1000,
                lastReviewedAt: now,
                lastRating: 'hard',
              };
      const streakPatch = bumpStreak(prev);
      return {
        ...prev,
        ...streakPatch,
        ...bumpToday(prev, wordId),
        totalReviews: prev.totalReviews + 1,
        progress: {
          ...prev.progress,
          [wordId]: next,
        },
      };
    });
  }, []);

  /** 카드에서 뜻까지 본 단어. '오늘 공부한 단어'와 연속 일수에만 세고, 외운 단어·복습 날짜는 바꾸지 않는다 */
  const markSeen = useCallback((wordId: string) => {
    setState((prev) => {
      const t = todayStr();
      if (prev.todayDate === t && prev.lastStudyDate === t && prev.todayWordIds?.includes(wordId)) return prev;
      return { ...prev, ...bumpStreak(prev), ...bumpToday(prev, wordId) };
    });
  }, []);

  const toggleStar = useCallback((wordId: string) => {
    setState((prev) => {
      const now = Date.now();
      const existing = prev.progress[wordId] ?? createWordProgress(wordId, now);
      const next = { ...existing, starred: !existing.starred };
      const progress = { ...prev.progress, [wordId]: next };
      // 공부한 적 없는 단어의 별표를 끄면 빈 기록을 남기지 않는다
      if (!next.starred && next.lastReviewedAt === null) delete progress[wordId];
      return { ...prev, progress };
    });
  }, []);

  const resetProgress = useCallback(() => {
    setState((prev) => ({
      ...defaultState(),
      settings: prev.settings,
    }));
  }, []);

  /** 백업 파일로 기록을 통째로 되살린다 */
  const importState = useCallback((data: Partial<VocaState>) => {
    const base = defaultState();
    const today = todayStr();
    setState({
      ...base,
      ...data,
      todayDate: today,
      todayCount: data.todayDate === today ? data.todayCount ?? 0 : 0,
      todayWordIds: data.todayDate === today ? data.todayWordIds ?? [] : [],
      progress: data.progress ?? {},
      settings: { ...base.settings, ...(data.settings ?? {}) },
    });
  }, []);

  return {
    state,
    importState,
    updateSettings,
    selectVolume,
    rateWord,
    markSeen,
    setQuickStatus,
    toggleStar,
    resetProgress,
  };
}
