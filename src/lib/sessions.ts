import { isLearned } from './fsrs';
import type {
  ActiveDeckSession,
  DeckNode,
  StudyMode,
  VocaIndexData,
  VolumeNode,
  WordProgress,
} from '../types/voca';

export const HIGH_FREQ_ID = 'high-freq';
export const REVIEW_ID = 'srs-due';
export const UNKNOWN_ID = 'srs-unk';
export const FAVORITES_ID = 'srs-star';

export function favoritesSession(wordIds: string[], mode: StudyMode = 'swipe'): ActiveDeckSession {
  return {
    id: FAVORITES_ID,
    title: '즐겨찾기',
    subtitle: '별표를 눌러 모아 둔 단어',
    wordIds,
    mode,
  };
}

export function deckSession(deck: DeckNode, mode: StudyMode = 'swipe'): ActiveDeckSession {
  return {
    id: deck.id,
    title: deck.title,
    subtitle: `${deck.volumeCode} · ${deck.chapterTitle}`,
    wordIds: deck.wordIds,
    mode,
  };
}

export function volumeWordIds(volume: VolumeNode): string[] {
  return Array.from(new Set(volume.decks.flatMap((d) => d.wordIds)));
}

export function volumeSession(volume: VolumeNode, mode: StudyMode = 'swipe'): ActiveDeckSession {
  return {
    id: `${volume.code}-ALL`,
    title: `${volume.code} 전 범위`,
    subtitle: volume.title,
    wordIds: volumeWordIds(volume),
    mode,
  };
}

/** 여러 권에 나온 단어 전부. 아직 못 외운 단어를 앞에, 그 안에서는 많이 나온 순서로 둔다. */
export function highFreqSession(
  index: VocaIndexData,
  progress: Record<string, WordProgress>,
  mode: StudyMode = 'swipe',
): ActiveDeckSession {
  const ids = index.highFreqWordIds;
  return {
    id: HIGH_FREQ_ID,
    title: '여러 권에 나온 단어',
    subtitle: `2권 이상에 나온 ${ids.length.toLocaleString()}단어`,
    wordIds: [
      ...ids.filter((id) => !isLearned(progress[id])),
      ...ids.filter((id) => isLearned(progress[id])),
    ],
    mode,
  };
}

/** 절 ID나 "V12-ALL"로 학습 세션을 다시 만든다 (주소로 바로 들어온 경우) */
export function sessionFromId(
  index: VocaIndexData,
  progress: Record<string, WordProgress>,
  id: string,
  mode: StudyMode,
): ActiveDeckSession | null {
  if (id === HIGH_FREQ_ID) return highFreqSession(index, progress, mode);
  for (const group of index.sections) {
    for (const volume of group.volumes) {
      if (id === `${volume.code}-ALL` && volume.decks.length) return volumeSession(volume, mode);
      const deck = volume.decks.find((d) => d.id === id);
      if (deck) return deckSession(deck, mode);
    }
  }
  return null;
}
