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
  return { ...word, ...sense, exampleKo: sense.exampleKo };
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
