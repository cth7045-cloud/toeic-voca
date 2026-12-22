import type { WordEntry, WordProgress } from '../types/voca';
import { isWordDue, needsQuiz } from './fsrs';
import { posGroup } from './pos';

export function shuffleDeterministic<T>(arr: T[], seedKey: string): T[] {
  const copy = [...arr];
  let seed = 0;
  for (let i = 0; i < seedKey.length; i++) {
    seed = (seed * 31 + seedKey.charCodeAt(i)) >>> 0;
  }
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = Math.floor((seed / 4294967296) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** 풀 때마다 순서가 달라지도록 매번 새로 섞는다 */
export function shuffleRandom<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** 문제로 낼 순서: 다시 볼 때가 된 단어(오래된 것부터) → 아직 못 외운 단어 → 이미 외운 단어 */
export function quizOrder(
  words: WordEntry[],
  progress: Record<string, WordProgress>,
  now = Date.now(),
): WordEntry[] {
  const due: WordEntry[] = [];
  const todo: WordEntry[] = [];
  const known: WordEntry[] = [];
  for (const w of words) {
    const p = progress[w.id];
    if (isWordDue(p, now)) due.push(w);
    else if (needsQuiz(p, now)) todo.push(w);
    else known.push(w);
  }
  due.sort((a, b) => progress[a.id].dueAt - progress[b.id].dueAt);
  return [...due, ...shuffleRandom(todo), ...shuffleRandom(known)];
}

const MIN_QUIZ = 10;

/**
 * 한 번에 풀 퀴즈 단어. 확인할 차례인 단어부터 고르고, 몇 개 안 남았으면 외운 단어를 섞어 10문제를 채운다.
 * onlyNeeded: '남은 N개 이어서 풀기'처럼 남은 단어만 낼 때
 */
export function pickQuizWords(
  words: WordEntry[],
  progress: Record<string, WordProgress>,
  size: number,
  onlyNeeded = false,
): WordEntry[] {
  const now = Date.now();
  const need = words.filter((w) => needsQuiz(progress[w.id], now)).length;
  const count = need === 0 ? size : Math.min(size, onlyNeeded ? need : Math.max(need, MIN_QUIZ));
  return shuffleRandom(quizOrder(words, progress, now).slice(0, count));
}

export const newSeed = () => Math.random().toString(36).slice(2);

const GIVEAWAY_TAG_RE = /\s*\((?:불가산|가산|복수형?|U|C)\)/g;

/** 문제와 보기에 쓸 뜻: 품사를 알려 주는 표시와, 정답 단어가 그대로 들어 있는 괄호를 뺀다 */
export function cleanOptionMeaning(meaning: string, word?: string): string {
  let out = meaning.replace(GIVEAWAY_TAG_RE, '');
  const stem = word?.toLowerCase().replace(/[^a-z]/g, '').slice(0, 4);
  if (stem && stem.length >= 3) {
    out = out.replace(/\s*\([^)]*\)/g, (paren) => (paren.toLowerCase().includes(stem) ? '' : paren));
  }
  // "~이 되다 + 형용사 보어 · 과거 became"처럼 뒤에 붙은 문법 설명은 문제에서 뺀다
  out = out.split(/\s+[·+]\s+/)[0];
  if (stem && stem.length >= 3 && out.toLowerCase().includes(stem)) {
    // "준비하다 p.p. prepared"처럼 괄호 없이 붙은 활용형도 뺀다
    out = out.split(/\s+(?:분사|상관접속사|구별|다의어|대조)\s/)[0];
    out = out.replace(/\s*(?:(?:p\.p\.|과거형?|복수형?|부정|불규칙|=)\s*)*[a-z][^가-힣]*$/i, '');
  }
  return out.replace(/\s{2,}/g, ' ').trim() || meaning;
}

function splitMeaning(meaning: string): string[] {
  return meaning
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .split(/[,;/·~∼=]/)
    .map((t) => t.replace(/[^가-힣a-zA-Z0-9]/g, ''))
    .filter(Boolean)
    .map((t) => {
      // 연기하다·연기되다·연기한은 같은 뜻으로 본다
      const stem = t.replace(/(?:하다|되다|시키다|하는|되는|한|된)$/, '');
      return stem.length >= 2 ? stem : t;
    });
}

const tokenCache = new WeakMap<WordEntry, Set<string>>();

/** 이 단어가 가진 모든 뜻 조각 (다른 권에 실린 뜻까지) */
export function meaningTokens(word: WordEntry): Set<string> {
  const hit = tokenCache.get(word);
  if (hit) return hit;
  const out = new Set(splitMeaning(word.meaning));
  if (word.baseMeaning) splitMeaning(word.baseMeaning).forEach((t) => out.add(t));
  for (const s of Object.values(word.senses ?? {})) splitMeaning(s.meaning).forEach((t) => out.add(t));
  tokenCache.set(word, out);
  return out;
}

function mentions(notes: string, word: string): boolean {
  const w = word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z])${w}(?:$|[^a-z])`, 'i').test(notes);
}

/** 둘을 한 문제에 같이 내면 답이 두 개가 될 수 있는지 (occur·happen처럼) */
export function isAmbiguousPair(a: WordEntry, b: WordEntry): boolean {
  if (a.id === b.id || a.word.toLowerCase() === b.word.toLowerCase()) return true;
  const ta = meaningTokens(a);
  for (const t of meaningTokens(b)) if (ta.has(t)) return true;
  return mentions(a.notes, b.word) || mentions(b.notes, a.word);
}

/**
 * 헷갈릴 만한 오답 고르기.
 * 같은 품사끼리, 정답과 뜻이 겹치지 않는 것만. 같은 단어장에서 먼저 찾고 모자라면 전체 단어에서 찾는다.
 */
export function pickDistractors(
  answer: WordEntry,
  deck: WordEntry[],
  allWords: WordEntry[],
  seedKey: string,
  options: { count?: number; singleWordOnly?: boolean } = {},
): WordEntry[] {
  const { count = 3, singleWordOnly = false } = options;
  const group = posGroup(answer.pos);
  const chosen: WordEntry[] = [];

  const take = (source: WordEntry[], samePos: boolean, tag: string) => {
    if (chosen.length >= count) return;
    for (const w of shuffleDeterministic(source, `${seedKey}-${tag}`)) {
      if (chosen.length >= count) return;
      if (singleWordOnly && w.word.includes(' ')) continue;
      if (samePos && posGroup(w.pos) !== group) continue;
      if (isAmbiguousPair(answer, w)) continue;
      if (chosen.some((c) => isAmbiguousPair(c, w))) continue;
      chosen.push(w);
    }
  };

  take(deck, true, 'deck');
  take(allWords, true, 'all');
  take(allWords, false, 'any');
  return chosen;
}

/** 짝맞추기 한 판에 뜻이 겹치는 단어가 같이 나오지 않도록, 받은 순서대로 묶는다 */
export function buildMatchRounds(
  words: WordEntry[],
  size = 4,
  maxRounds = 5,
): WordEntry[][] {
  const rest = [...words];
  const rounds: WordEntry[][] = [];
  while (rest.length && rounds.length < maxRounds) {
    const round: WordEntry[] = [];
    for (let i = 0; i < rest.length && round.length < size; ) {
      if (round.some((r) => isAmbiguousPair(r, rest[i]))) i += 1;
      else round.push(...rest.splice(i, 1));
    }
    if (round.length < 2) break;
    rounds.push(round);
  }
  return rounds;
}
