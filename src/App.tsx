import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Moon, Settings, Sun } from 'lucide-react';
import { DecksView } from './components/DecksView';
import { HideMaskList } from './components/HideMaskList';
import { SwipeCards } from './components/SwipeCards';
import { BlinkPlayer } from './components/BlinkPlayer';
import { QuizModes } from './components/QuizModes';
import { SrsHubView } from './components/SrsHubView';
import { SearchView } from './components/SearchView';
import { SettingsSheet } from './components/SettingsSheet';
import { isWordDue } from './lib/fsrs';
import { wordsMapForSession } from './lib/senses';
import { stopSpeaking } from './lib/tts';
import { useVocaStore } from './store/useVocaStore';
import type {
  ActiveDeckSession,
  StudyMode,
  VocaIndexData,
  VocaWordsData,
} from './types/voca';

type TabId = 'decks' | 'srs' | 'blink' | 'search';
const TAB_IDS: TabId[] = ['decks', 'srs', 'blink', 'search'];
const STUDY_MODES: StudyMode[] = ['list', 'swipe', 'blink', 'quiz', 'cloze', 'match'];

/** 처음 열 때 주소 끝(#search, #study/V12-1.1/quiz 등)을 읽어 그 화면으로 바로 연다 */
function parseInitialHash(hash: string): { tab: TabId; studyId?: string; mode?: StudyMode } {
  const h = hash.replace(/^#/, '');
  if ((TAB_IDS as string[]).includes(h)) return { tab: h as TabId };
  const m = /^study\/([^/]+)\/([a-z]+)$/.exec(h);
  if (m) {
    const mode = (STUDY_MODES as string[]).includes(m[2]) ? (m[2] as StudyMode) : 'swipe';
    let studyId = m[1];
    try {
      studyId = decodeURIComponent(m[1]);
    } catch {
      // 잘못된 주소는 그대로 둔다
    }
    return { tab: 'decks', studyId, mode };
  }
  return { tab: 'decks' };
}

/** 절 ID나 "V12-ALL"로 학습 세션을 다시 만든다 (주소로 바로 들어온 경우) */
function sessionFromId(index: VocaIndexData, id: string, mode: StudyMode): ActiveDeckSession | null {
  for (const sec of index.sections) {
    for (const vol of sec.volumes) {
      if (id === `${vol.code}-ALL` && vol.decks.length) {
        return {
          id,
          title: `${vol.code} 전 범위`,
          subtitle: vol.title,
          wordIds: Array.from(new Set(vol.decks.flatMap((d) => d.wordIds))),
          mode,
        };
      }
      const deck = vol.decks.find((d) => d.id === id);
      if (deck) {
        return {
          id: deck.id,
          title: deck.title,
          subtitle: `${deck.volumeCode} · ${deck.chapterTitle}`,
          wordIds: deck.wordIds,
          mode,
        };
      }
    }
  }
  if (id === 'high-freq') {
    return {
      id,
      title: '전 권 핵심 빈출 단어',
      subtitle: `2권 이상 중복 출현 ${index.highFreqWordIds.length.toLocaleString()}단어`,
      wordIds: index.highFreqWordIds.slice(0, 80),
      mode,
    };
  }
  return null;
}

interface NavHistoryState {
  lexikonNav: true;
  idx: number;
  tab: TabId;
  session: ActiveDeckSession | null;
}

function buildNavHash(tab: TabId, session: ActiveDeckSession | null): string {
  if (session) {
    return `#study/${encodeURIComponent(session.id)}/${session.mode}`;
  }
  return `#${tab}`;
}

export default function App() {
  const [indexData, setIndexData] = useState<VocaIndexData | null>(null);
  const [wordsData, setWordsData] = useState<VocaWordsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<TabId>('decks');
  const [session, setSession] = useState<ActiveDeckSession | null>(null);
  const [blinkScope, setBlinkScope] = useState<'highfreq' | 'due' | 'starred' | 'vol'>('highfreq');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const pendingStudyRef = useRef<{ id: string; mode: StudyMode } | null>(null);

  // 브라우저·안드로이드 뒤로가기 히스토리 스택 동기화
  const historyIdxRef = useRef(0);
  const sessionOriginIdxRef = useRef<number | null>(null);

  useEffect(() => {
    const existing = window.history.state as Partial<NavHistoryState> | null;
    if (existing?.lexikonNav && typeof existing.idx === 'number') {
      historyIdxRef.current = existing.idx;
      if (existing.tab) setTab(existing.tab);
      if (existing.session !== undefined) {
        setSession(existing.session ?? null);
        sessionOriginIdxRef.current = existing.session ? Math.max(0, existing.idx - 1) : null;
      }
    } else {
      const initial = parseInitialHash(window.location.hash);
      const rootState: NavHistoryState = {
        lexikonNav: true,
        idx: 0,
        tab: initial.tab,
        session: null,
      };
      window.history.replaceState(rootState, '', buildNavHash(initial.tab, null));
      historyIdxRef.current = 0;
      sessionOriginIdxRef.current = null;
      if (initial.tab !== 'decks') setTab(initial.tab);
      if (initial.studyId && initial.mode) {
        pendingStudyRef.current = { id: initial.studyId, mode: initial.mode };
      }
    }

    const handlePopState = (e: PopStateEvent) => {
      stopSpeaking();
      const st = e.state as Partial<NavHistoryState> | null;
      if (st?.lexikonNav) {
        const nextIdx = typeof st.idx === 'number' ? st.idx : 0;
        historyIdxRef.current = nextIdx;
        setTab(st.tab ?? 'decks');
        const nextSession = st.session ?? null;
        setSession(nextSession);
        if (!nextSession) {
          sessionOriginIdxRef.current = null;
        } else if (sessionOriginIdxRef.current === null) {
          sessionOriginIdxRef.current = Math.max(0, nextIdx - 1);
        }
      } else {
        historyIdxRef.current = 0;
        sessionOriginIdxRef.current = null;
        setTab('decks');
        setSession(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTab = useCallback(
    (nextTab: TabId) => {
      if (nextTab === tab && !session) return;
      stopSpeaking();
      const nextIdx = historyIdxRef.current + 1;
      historyIdxRef.current = nextIdx;
      sessionOriginIdxRef.current = null;
      const nextState: NavHistoryState = {
        lexikonNav: true,
        idx: nextIdx,
        tab: nextTab,
        session: null,
      };
      window.history.pushState(nextState, '', buildNavHash(nextTab, null));
      setTab(nextTab);
      setSession(null);
    },
    [tab, session],
  );

  const launchSession = useCallback(
    (nextSession: ActiveDeckSession) => {
      stopSpeaking();
      if (sessionOriginIdxRef.current === null) {
        sessionOriginIdxRef.current = historyIdxRef.current;
      }
      const nextIdx = historyIdxRef.current + 1;
      historyIdxRef.current = nextIdx;
      const nextState: NavHistoryState = {
        lexikonNav: true,
        idx: nextIdx,
        tab,
        session: nextSession,
      };
      window.history.pushState(nextState, '', buildNavHash(tab, nextSession));
      setSession(nextSession);
    },
    [tab],
  );

  const closeSession = useCallback(() => {
    stopSpeaking();
    const originIdx = sessionOriginIdxRef.current;
    const delta = originIdx !== null ? originIdx - historyIdxRef.current : -1;
    if (delta < 0 && historyIdxRef.current > 0) {
      window.history.go(delta);
    } else {
      sessionOriginIdxRef.current = null;
      setSession(null);
    }
  }, []);

  const {
    state,
    importState,
    updateSettings,
    selectVolume,
    rateWord,
    setQuickStatus,
    toggleStar,
    resetProgress,
  } = useVocaStore();

  // 풀스크린 학습 세션 열릴 때 배경 스크롤 잠금 (이중 스크롤바 방지)
  useEffect(() => {
    document.body.style.overflow = session ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [session]);

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch('/data/voca_index.json').then((r) => {
        if (!r.ok) throw new Error('voca_index.json 로드 실패');
        return r.json() as Promise<VocaIndexData>;
      }),
      fetch('/data/voca_words.json').then((r) => {
        if (!r.ok) throw new Error('voca_words.json 로드 실패');
        return r.json() as Promise<VocaWordsData>;
      }),
    ])
      .then(([idx, wrds]) => {
        if (!alive) return;
        setIndexData(idx);
        setWordsData(wrds);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : '데이터 로드 오류');
      });
    return () => {
      alive = false;
    };
  }, []);

  // 주소로 특정 절 학습 화면에 바로 들어온 경우, 데이터를 불러온 뒤 그 세션을 연다
  useEffect(() => {
    const pending = pendingStudyRef.current;
    if (!pending || !indexData) return;
    pendingStudyRef.current = null;
    const restored = sessionFromId(indexData, pending.id, pending.mode);
    if (restored) launchSession(restored);
  }, [indexData, launchSession]);

  const dueIds = useMemo(() => {
    const now = Date.now();
    const map = wordsData?.words;
    return Object.values(state.progress)
      .filter((p) => isWordDue(p, now) && (!map || Boolean(map[p.wordId])))
      .map((p) => p.wordId);
  }, [state.progress, wordsData]);

  const starredIds = useMemo(() => {
    const map = wordsData?.words;
    return Object.values(state.progress)
      .filter((p) => p.starred && (!map || Boolean(map[p.wordId])))
      .map((p) => p.wordId);
  }, [state.progress, wordsData]);

  const standaloneBlinkSession = useMemo<ActiveDeckSession | null>(() => {
    if (!indexData) return null;
    if (blinkScope === 'due' && dueIds.length > 0) {
      return { id: 'tab-due', title: '오늘 복습', subtitle: '자동 재생', wordIds: dueIds, mode: 'blink' };
    }
    if (blinkScope === 'starred' && starredIds.length > 0) {
      return { id: 'tab-star', title: '별표 단어장', subtitle: '자동 재생', wordIds: starredIds, mode: 'blink' };
    }
    if (blinkScope === 'vol') {
      for (const s of indexData.sections) {
        const vol = s.volumes.find((v) => v.code === state.selectedVolumeCode);
        if (vol && vol.decks.length) {
          const ids = Array.from(new Set(vol.decks.flatMap((d) => d.wordIds)));
          return { id: `tab-${vol.code}`, title: `${vol.code} ${vol.title}`, subtitle: '권 전체', wordIds: ids, mode: 'blink' };
        }
      }
    }
    return {
      id: 'tab-highfreq',
      title: '전 권 핵심 빈출 단어',
      subtitle: '2권 이상 중복 출현',
      wordIds: indexData.highFreqWordIds.slice(0, 80),
      mode: 'blink',
    };
  }, [indexData, blinkScope, dueIds, starredIds, state.selectedVolumeCode]);

  const switchSessionMode = useCallback(
    (newMode: StudyMode, filteredIds?: string[]) => {
      if (!session) return;
      const nextWordIds = filteredIds && filteredIds.length ? filteredIds : session.wordIds;
      if (newMode === session.mode && nextWordIds === session.wordIds) return;
      stopSpeaking();
      const nextSession: ActiveDeckSession = {
        ...session,
        wordIds: nextWordIds,
        mode: newMode,
      };
      const nextIdx = historyIdxRef.current + 1;
      historyIdxRef.current = nextIdx;
      const nextState: NavHistoryState = {
        lexikonNav: true,
        idx: nextIdx,
        tab,
        session: nextSession,
      };
      window.history.pushState(nextState, '', buildNavHash(tab, nextSession));
      setSession(nextSession);
    },
    [session, tab],
  );

  // 절 단어장으로 들어간 세션에서는 그 절 교재 단어장의 뜻·설명을 보여 준다
  const sessionWordsMap = useMemo(() => {
    if (!wordsData) return null;
    if (!session) return wordsData.words;
    return wordsMapForSession(wordsData.words, session.id, session.wordIds);
  }, [wordsData, session]);

  if (error) {
    return (
      <div className="mx-auto flex min-h-screen max-w-[440px] flex-col items-center justify-center px-6 text-center">
        <p className="text-[15px] font-bold text-[var(--accent)]">단어장 데이터 로드 실패</p>
        <p className="mt-1 text-[13px] text-[var(--muted)]">{error}</p>
      </div>
    );
  }

  if (!indexData || !wordsData) {
    return (
      <div className="mx-auto flex min-h-screen max-w-[440px] flex-col items-center justify-center gap-3">
        <span className="font-mono-num text-[12px] tracking-[0.2em] text-[var(--muted)]">
          단어장을 불러오는 중…
        </span>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-[440px] border-x border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]">
      {/* 극단적으로 심플한 에디토리얼 1줄 헤더 */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--line)] bg-[var(--paper)]/95 px-5 py-3.5 backdrop-blur-sm">
        <div className="flex items-baseline gap-2">
          <h1 className="font-mono-num text-[13.5px] font-semibold tracking-[0.18em] text-[var(--ink)]">
            LEXIKON
          </h1>
          <span className="font-mono-num text-[10.5px] text-[var(--muted)]">
            토익 {indexData.stats.loadedVolumes}권
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="font-mono-num flex items-center gap-1.5 text-[12px] text-[var(--ink-soft)]">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: state.todayCount > 0 ? 'var(--accent)' : 'var(--line-strong)' }}
            />
            <span>
              {state.todayCount}/{state.settings.dailyGoalWords}단어
            </span>
          </div>

          <button
            type="button"
            aria-label="설정"
            onClick={() => setSettingsOpen(true)}
            className="text-[var(--ink-soft)] transition-colors hover:text-[var(--ink)]"
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            aria-label={state.settings.darkMode ? '라이트 모드' : '다크 모드'}
            onClick={() => updateSettings({ darkMode: !state.settings.darkMode })}
            className="text-[var(--ink-soft)] transition-colors hover:text-[var(--ink)]"
          >
            {state.settings.darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main>
        {tab === 'decks' && (
          <DecksView
            indexData={indexData}
            state={state}
            onSelectVolume={selectVolume}
            onLaunchSession={launchSession}
          />
        )}

        {tab === 'srs' && (
          <SrsHubView
            wordsMap={wordsData.words}
            state={state}
            onLaunchSession={launchSession}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {tab === 'blink' && standaloneBlinkSession && (
          <div>
            <div className="no-scrollbar flex items-center gap-4 overflow-x-auto border-b border-[var(--line)] px-5 pt-3">
              {(
                [
                  ['highfreq', '핵심 빈출'],
                  ['vol', `${state.selectedVolumeCode} 전체`],
                  ['due', `복습 (${dueIds.length})`],
                  ['starred', `별표 (${starredIds.length})`],
                ] as const
              ).map(([k, lbl]) => {
                const active = blinkScope === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setBlinkScope(k)}
                    className={`relative shrink-0 pb-2.5 text-[13px] font-bold transition-colors ${
                      active ? 'text-[var(--ink)]' : 'text-[var(--muted)]'
                    }`}
                  >
                    {lbl}
                    {active && (
                      <span className="absolute right-0 bottom-0 left-0 h-[2px] bg-[var(--accent)]" />
                    )}
                  </button>
                );
              })}
            </div>
            <BlinkPlayer
              session={standaloneBlinkSession}
              wordsMap={wordsData.words}
              state={state}
              onUpdateSettings={updateSettings}
              onSetStatus={setQuickStatus}
              onToggleStar={toggleStar}
              standalone
            />
          </div>
        )}

        {tab === 'search' && (
          <SearchView
            wordsMap={wordsData.words}
            state={state}
            onToggleStar={toggleStar}
          />
        )}
      </main>

      {/* 하단 초심플 타이포그래피 4탭 바 */}
      <nav
        aria-label="단어장 메뉴"
        className="fixed right-0 bottom-0 left-0 z-30 mx-auto max-w-[440px] border-t border-[var(--line)] bg-[var(--paper)]/95 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm"
      >
        <div className="grid grid-cols-4">
          <NavTab active={tab === 'decks'} label="목차" onClick={() => navigateTab('decks')} />
          <NavTab
            active={tab === 'srs'}
            label="복습"
            count={dueIds.length}
            onClick={() => navigateTab('srs')}
          />
          <NavTab active={tab === 'blink'} label="깜빡이" onClick={() => navigateTab('blink')} />
          <NavTab active={tab === 'search'} label="색인" onClick={() => navigateTab('search')} />
        </div>
      </nav>

      {settingsOpen && (
        <SettingsSheet
          state={state}
          onUpdateSettings={updateSettings}
          onImportState={importState}
          onResetProgress={resetProgress}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* 풀스크린 학습 세션 */}
      {session?.mode === 'list' && (
        <HideMaskList
          session={session}
          wordsMap={sessionWordsMap ?? wordsData.words}
          state={state}
          onSwitchMode={switchSessionMode}
          onSetStatus={setQuickStatus}
          onToggleStar={toggleStar}
          onClose={closeSession}
        />
      )}

      {session?.mode === 'swipe' && (
        <SwipeCards
          session={session}
          wordsMap={sessionWordsMap ?? wordsData.words}
          state={state}
          onSwitchMode={switchSessionMode}
          onRateWord={rateWord}
          onToggleStar={toggleStar}
          onUpdateSettings={updateSettings}
          onClose={closeSession}
        />
      )}

      {session?.mode === 'blink' && (
        <BlinkPlayer
          session={session}
          wordsMap={sessionWordsMap ?? wordsData.words}
          state={state}
          onSwitchMode={switchSessionMode}
          onUpdateSettings={updateSettings}
          onSetStatus={setQuickStatus}
          onToggleStar={toggleStar}
          onClose={closeSession}
        />
      )}

      {(session?.mode === 'quiz' || session?.mode === 'cloze' || session?.mode === 'match') && (
        <QuizModes
          session={session}
          wordsMap={sessionWordsMap ?? wordsData.words}
          state={state}
          onSwitchMode={switchSessionMode}
          onRateWord={rateWord}
          onClose={closeSession}
        />
      )}
    </div>
  );
}

const NavTab: React.FC<{
  active: boolean;
  label: string;
  count?: number;
  onClick: () => void;
}> = ({ active, label, count, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex flex-col items-center justify-center gap-1 py-0.5"
  >
    <span
      className={`inline-flex items-center gap-1 text-[13px] font-bold transition-colors ${
        active ? 'text-[var(--ink)]' : 'text-[var(--muted)]'
      }`}
    >
      {label}
      {count !== undefined && count > 0 && (
        <span className="font-mono-num text-[11px] font-semibold text-[var(--accent)]">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </span>
    <span
      className="h-1 w-1 rounded-full transition-opacity"
      style={{
        backgroundColor: 'var(--accent)',
        opacity: active ? 1 : 0,
      }}
    />
  </button>
);
