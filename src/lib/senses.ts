import type { WordEntry } from '../types/voca';

/**
 * 학습 세션에 맞는 단어 설명을 고른다.
 * - 절 단어장 세션(ID 예: "V12-1.1"): 그 절 교재 단어장의 설명
 * - 권 전체 세션(ID 예: "V12-ALL"): 그 권에서 처음 나온 절의 설명
 * - 그 밖의 세션(복습, 빈출 등): 기본 설명(첫 출현)
 */
export function senseForSession(word: WordEntry, sessionId: string | null | undefined): WordEntry {
  if (!sessionId || !word.senses) return word;
  let sense = word.senses[sessionId];
  if (!sense) {
    const volAll = /^(V\d{2})-ALL$/.exec(sessionId);
    if (volAll) {
      const firstDeckInVol = word.sections.find((d) => d.startsWith(`${volAll[1]}-`));
      if (firstDeckInVol) sense = word.senses[firstDeckInVol];
    }
  }
  if (!sense) return word;
  return {
    ...word,
    ...sense,
    exampleKo: sense.exampleKo,
    baseMeaning: word.meaning,
    basePos: word.pos,
  };
}

export interface MeaningVariant {
  decks: string[];
  pos: string;
  meaning: string;
}

/** "연기하다, 미루다 (= postpone)" → ["연기하다", "미루다"] */
function meaningParts(meaning: string): string[] {
  return meaning
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(?:n|v|adj|adv)\./g, ',')
    .split(/[,;/·]/)
    .map((t) => t.replace(/[^가-힣a-zA-Z0-9]/g, ''))
    .filter(Boolean);
}

/**
 * 같은 단어가 다른 권·절 단어장에서 다른 뜻으로 실린 경우를 모아 준다.
 * 지금 화면에 보이는 뜻과 같거나, 순서만 바꾼 뜻은 빼고 새로운 뜻이 들어 있는 것만 돌려준다.
 */
export function meaningVariants(word: WordEntry): MeaningVariant[] {
  if (!word.senses) return [];
  const baseMeaning = word.baseMeaning ?? word.meaning;
  const basePos = word.basePos ?? word.pos;
  const groups = new Map<string, MeaningVariant>();
  for (const deckId of word.sections) {
    const s = word.senses[deckId];
    const meaning = (s?.meaning || baseMeaning).trim();
    const pos = s?.pos || basePos;
    if (!meaning) continue;
    const g = groups.get(meaning);
    if (g) g.decks.push(deckId);
    else groups.set(meaning, { decks: [deckId], pos, meaning });
  }
  const seen = new Set(meaningParts(word.meaning));
  const out: MeaningVariant[] = [];
  for (const g of [...groups.values()].sort((a, b) => b.decks.length - a.decks.length)) {
    const fresh = meaningParts(g.meaning).filter((t) => !seen.has(t));
    if (fresh.length === 0) continue;
    fresh.forEach((t) => seen.add(t));
    out.push(g);
  }
  return out;
}

/** "V03-3.2" → "V03 3.2절" */
export function deckLabel(deckId: string): string {
  const m = /^(V\d{2})-(.+)$/.exec(deckId);
  return m ? `${m[1]} ${m[2]}절` : deckId;
}

export function wordsMapForSession(
  wordsMap: Record<string, WordEntry>,
  sessionId: string | null | undefined,
  wordIds: string[],
): Record<string, WordEntry> {
  if (!sessionId) return wordsMap;
  let changed = false;
  const out: Record<string, WordEntry> = { ...wordsMap };
  for (const id of wordIds) {
    const w = wordsMap[id];
    if (!w || !w.senses) continue;
    const s = senseForSession(w, sessionId);
    if (s !== w) {
      out[id] = s;
      changed = true;
    }
  }
  return changed ? out : wordsMap;
}
