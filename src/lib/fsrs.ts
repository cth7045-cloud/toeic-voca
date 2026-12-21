import type { FsrsRating, WordProgress } from '../types/voca';

const DAY_MS = 24 * 60 * 60 * 1000;
const TEN_MIN_MS = 10 * 60 * 1000;

export function createWordProgress(wordId: string, now = Date.now()): WordProgress {
  return {
    wordId,
    status: 'learning',
    starred: false,
    stability: 1.0,
    difficulty: 5.0,
    intervalDays: 0,
    reps: 0,
    lapses: 0,
    dueAt: now,
    lastReviewedAt: null,
  };
}

/**
 * FSRS-lite 간격 반복 스케줄러 (Stability S / Difficulty D 기반)
 * - 모름(again): 10분 후 재복습, status='unknown', 난이도(D) 상승
 * - 애매(hard): 1일(또는 S*1.2) 후 복습, status='learning'
 * - 외움/완벽(good): 1일 → 3일 → 7일 → S*(1 + (11 - D)*0.22) 확장, reps>=3 시 mastered
 */
export function reviewWordFsrs(
  prev: WordProgress | undefined,
  wordId: string,
  rating: FsrsRating,
  now = Date.now(),
): WordProgress {
  const base = prev ? { ...prev } : createWordProgress(wordId, now);
  let { stability, difficulty, intervalDays, reps, lapses } = base;
  let dueAt: number;
  let status: WordProgress['status'];

  if (rating === 'again') {
    reps = 0;
    lapses += 1;
    difficulty = Math.min(9.5, Number((difficulty + 0.8).toFixed(2)));
    stability = 0.01;
    intervalDays = 0;
    dueAt = now + TEN_MIN_MS;
    status = 'unknown';
  } else if (rating === 'hard') {
    reps = Math.max(1, reps);
    difficulty = Math.min(9.0, Number((difficulty + 0.25).toFixed(2)));
    intervalDays = intervalDays <= 1 ? 1 : Math.max(1, Math.round(intervalDays * 1.25));
    stability = Math.max(1.0, intervalDays);
    dueAt = now + intervalDays * DAY_MS;
    status = 'learning';
  } else {
    reps += 1;
    difficulty = Math.max(1.5, Number((difficulty - 0.35).toFixed(2)));
    if (reps === 1) {
      intervalDays = 1;
    } else if (reps === 2) {
      intervalDays = 3;
    } else if (reps === 3) {
      intervalDays = 7;
    } else {
      const mult = 1 + (11 - difficulty) * 0.22;
      intervalDays = Math.min(180, Math.max(7, Math.round(Math.max(stability, intervalDays) * mult)));
    }
    stability = intervalDays;
    dueAt = now + intervalDays * DAY_MS;
    status = reps >= 3 && intervalDays >= 7 ? 'mastered' : 'learning';
  }

  return {
    ...base,
    status,
    stability,
    difficulty,
    intervalDays,
    reps,
    lapses,
    dueAt,
    lastReviewedAt: now,
  };
}

export function previewIntervalLabel(
  prev: WordProgress | undefined,
  wordId: string,
  rating: FsrsRating,
): string {
  const next = reviewWordFsrs(prev, wordId, rating, 0);
  if (rating === 'again') return '10분 후';
  if (next.intervalDays === 1) return '내일';
  return `${next.intervalDays}일 후`;
}

export function isWordDue(p: WordProgress | undefined, now = Date.now()): boolean {
  if (!p) return false;
  return p.dueAt <= now;
}
