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

function isSameLocalDay(a: number, b: number): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return (
    x.getFullYear() === y.getFullYear() &&
    x.getMonth() === y.getMonth() &&
    x.getDate() === y.getDate()
  );
}

/**
 * FSRS-lite 간격 반복 스케줄러 (Stability S / Difficulty D 기반)
 * - 모름(again): 10분 후 재복습, status='unknown', 난이도(D) 상승
 * - 애매(hard): 1일(또는 간격*1.25) 후 복습, status='learning'
 * - 외움/완벽(good): 3일 → 7일 → 14일 → S*(1 + (11 - D)*0.22) 확장, 3회 이상·간격 7일 이상이면 mastered(완벽 암기)
 *   (애매보다 항상 간격이 길도록 첫 '외웠음'도 3일)
 * - 같은 날 '외웠음'을 여러 번 눌러도 간격은 하루에 한 번만 늘어난다.
 */
export function reviewWordFsrs(
  prev: WordProgress | undefined,
  wordId: string,
  rating: FsrsRating,
  now = Date.now(),
): WordProgress {
  const base = prev ? { ...prev } : createWordProgress(wordId, now);

  if (
    rating === 'good' &&
    base.lastRating === 'good' &&
    base.lastReviewedAt !== null &&
    base.intervalDays >= 1 &&
    isSameLocalDay(base.lastReviewedAt, now)
  ) {
    return { ...base, lastReviewedAt: now };
  }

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
    difficulty = Math.min(9.0, Number((difficulty + 0.25).toFixed(2)));
    intervalDays = intervalDays <= 1 ? 1 : Math.max(1, Math.round(intervalDays * 1.25));
    stability = Math.max(1.0, intervalDays);
    dueAt = now + intervalDays * DAY_MS;
    status = 'learning';
  } else {
    reps += 1;
    difficulty = Math.max(1.5, Number((difficulty - 0.35).toFixed(2)));
    if (reps === 1) {
      intervalDays = 3;
    } else if (reps === 2) {
      intervalDays = 7;
    } else if (reps === 3) {
      intervalDays = 14;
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
    lastRating: rating,
  };
}

/** 진도에 '외운 단어'로 세는지: 마지막 평가가 외웠음이거나 완벽 암기 상태 */
export function isLearned(p: WordProgress | undefined): boolean {
  if (!p) return false;
  if (p.status === 'mastered') return true;
  if (p.status === 'unknown') return false;
  if (p.lastRating) return p.lastRating === 'good';
  // 예전 기록(lastRating 없음): 외웠음을 한 번 이상 눌러 간격이 생긴 단어
  return p.reps >= 1 && p.intervalDays >= 1 && p.difficulty < 5;
}

export function previewIntervalLabel(
  prev: WordProgress | undefined,
  wordId: string,
  rating: FsrsRating,
): string {
  const next = reviewWordFsrs(prev, wordId, rating);
  if (rating === 'again') return '10분 후';
  if (next.intervalDays === 1) return '내일';
  return `${next.intervalDays}일 후`;
}

export function isWordDue(p: WordProgress | undefined, now = Date.now()): boolean {
  // 별표만 찍고 아직 공부하지 않은 단어는 복습 대상이 아니다
  if (!p || p.lastReviewedAt === null) return false;
  return p.dueAt <= now;
}
