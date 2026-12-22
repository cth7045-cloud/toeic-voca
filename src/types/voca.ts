export type AccentCode = 'US' | 'UK' | 'AU';
export type FsrsRating = 'again' | 'hard' | 'good';
/** 카드·목록에서 무엇을 가리고 볼지 */
export type MaskMode = 'none' | 'meaning' | 'word';
export type StudyMode = 'list' | 'swipe' | 'blink' | 'quiz' | 'cloze' | 'match';

/** 같은 단어라도 권·절마다 교재 단어장의 설명이 다를 수 있어 절 ID별로 보관한다. */
export interface WordSense {
  pos: string;
  ipaUs: string;
  ipaUk: string;
  meaning: string;
  notes: string;
  example: string;
  exampleKo?: string;
  category: string;
}

export interface WordEntry {
  id: string;
  word: string;
  pos: string;
  ipaUs: string;
  ipaUk: string;
  meaning: string;
  notes: string;
  example: string;
  exampleKo?: string;
  category: string;
  freq: number;
  volumes: string[];
  sections: string[];
  /** 절 ID(예: "V12-1.1") → 그 절 단어장의 설명. 기본값(첫 출현)과 다를 때만 들어 있다. */
  senses?: Record<string, WordSense>;
  /** 절별 설명으로 바꿔 보여 줄 때, 원래(첫 출현) 뜻·품사를 함께 들고 다닌다 */
  baseMeaning?: string;
  basePos?: string;
}

export interface DeckNode {
  id: string;
  volumeCode: string;
  chapterNumber: number;
  chapterTitle: string;
  sectionCode: string;
  title: string;
  wordCount: number;
  wordIds: string[];
}

export interface VolumeNode {
  code: string;
  short: string;
  title: string;
  available: boolean;
  deckCount: number;
  uniqueWordCount: number;
  decks: DeckNode[];
}

export interface SectionGroup {
  id: string;
  title: string;
  shortTitle: string;
  badge: string;
  volumes: VolumeNode[];
}

export interface VocaIndexData {
  version: string;
  generatedAt: string;
  stats: {
    loadedVolumes: number;
    totalDecks: number;
    totalOccurrences: number;
    uniqueWords: number;
    highFreqWords: number;
  };
  highFreqWordIds: string[];
  sections: SectionGroup[];
}

export interface VocaWordsData {
  version: string;
  generatedAt: string;
  count: number;
  words: Record<string, WordEntry>;
}

export interface WordProgress {
  wordId: string;
  status: 'unknown' | 'learning' | 'mastered';
  starred: boolean;
  stability: number;
  difficulty: number;
  intervalDays: number;
  reps: number;
  lapses: number;
  dueAt: number;
  lastReviewedAt: number | null;
  /** 마지막 평가. 퀴즈에서 맞히면 good, 틀리면 again (hard는 예전 기록에만 있다). 진도 계산에 쓴다. */
  lastRating?: FsrsRating;
}

export interface VocaSettings {
  darkMode: boolean;
  accent: AccentCode;
  speechRate: number;
  autoSpeak: boolean;
  dailyGoalWords: number;
  blinkPauseSec: number;
  blinkReadExample: boolean;
  blinkDirection: 'en-ko' | 'ko-en';
  /** 퀴즈·빈칸에서 맞히면 1초 뒤 자동으로 다음 문제 */
  autoAdvance: boolean;
  /** 카드·목록에서 마지막으로 고른 가리기 방식 */
  cardMask: MaskMode;
}

export interface VocaState {
  todayDate: string;
  todayCount: number;
  /** 오늘 학습한 단어 ID (같은 단어는 하루에 한 번만 센다) */
  todayWordIds: string[];
  streak: number;
  lastStudyDate: string | null;
  totalReviews: number;
  progress: Record<string, WordProgress>;
  settings: VocaSettings;
  selectedSectionId: string;
  selectedVolumeCode: string;
}

export interface ActiveDeckSession {
  id: string;
  title: string;
  subtitle: string;
  wordIds: string[];
  mode: StudyMode;
}
