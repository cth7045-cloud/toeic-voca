import { useCallback, useEffect, useState } from 'react';
import { createWordProgress, reviewWordFsrs } from '../lib/fsrs';
import type { FsrsRating, VocaSettings, VocaState, WordProgress } from '../types/voca';

const STORAGE_KEY = 'toeic_voca_studio_v1';

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function yesterdayStr(): string {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function defaultState(): VocaState {
  return {
    todayDate: todayStr(),
    todayCount: 0,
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
      progress: parsed.progress ?? {},
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return defaultState();
  }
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
      meta.setAttribute('content', state.settings.darkMode ? '#111110' : '#F4F1EA');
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
      const t = todayStr();
      const streakPatch = bumpStreak(prev);
      return {
        ...prev,
        ...streakPatch,
        todayDate: t,
        todayCount: (prev.todayDate === t ? prev.todayCount : 0) + 1,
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
              }
            : {
                ...existing,
                status: 'learning',
                dueAt: now + 24 * 60 * 60 * 1000,
                lastReviewedAt: now,
              };
      const t = todayStr();
      const streakPatch = bumpStreak(prev);
      return {
        ...prev,
        ...streakPatch,
        todayDate: t,
        todayCount: (prev.todayDate === t ? prev.todayCount : 0) + 1,
        totalReviews: prev.totalReviews + 1,
        progress: {
          ...prev.progress,
          [wordId]: next,
        },
      };
    });
  }, []);

  const toggleStar = useCallback((wordId: string) => {
    setState((prev) => {
      const now = Date.now();
      const existing = prev.progress[wordId] ?? createWordProgress(wordId, now);
      return {
        ...prev,
        progress: {
          ...prev.progress,
          [wordId]: {
            ...existing,
            starred: !existing.starred,
          },
        },
      };
    });
  }, []);

  const resetProgress = useCallback(() => {
    setState((prev) => ({
      ...defaultState(),
      settings: prev.settings,
    }));
  }, []);

  return {
    state,
    updateSettings,
    selectVolume,
    rateWord,
    setQuickStatus,
    toggleStar,
    resetProgress,
  };
}
