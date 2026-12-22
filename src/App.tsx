import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, History, Moon, Search, Settings, Sun } from 'lucide-react';
import { DecksView } from './components/DecksView';
import { HideMaskList } from './components/HideMaskList';
import { SwipeCards } from './components/SwipeCards';
import { QuizModes } from './components/QuizModes';
import { SrsHubView } from './components/SrsHubView';
import { SearchView } from './components/SearchView';
import { SettingsSheet } from './components/SettingsSheet';
import { Button, IconButton } from './components/ui';
import { isWordDue } from './lib/fsrs';
import { wordsMapForSession } from './lib/senses';
import { sessionFromId } from './lib/sessions';
import { stopSpeaking } from './lib/tts';
import { dailyStats, useVocaStore } from './store/useVocaStore';
import type {
  ActiveDeckSession,
  StudyMode,
  VocaIndexData,
  VocaWordsData,
} from './types/voca';

type TabId = 'decks' | 'srs' | 'search';
const TAB_IDS: TabId[] = ['decks', 'srs', 'search'];
const asTab = (t: unknown): TabId => ((TAB_IDS as unknown[]).includes(t) ? (t as TabId) : 'decks');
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

interface NavHistoryState {
  lexikonNav: true;
  idx: number;
  tab: TabId;
  session: ActiveDeckSession | null;
  /** 설정 창·학습 방법 메뉴가 떠 있는 칸 (useBackClose) */
  overlay?: boolean;
}

function buildNavHash(tab: TabId, session: ActiveDeckSession | null): string {
  if (session) {
    return `#study/${encodeURIComponent(session.id)}/${session.mode}`;
  }
  return `#${tab}`;
}

/** 1분마다, 그리고 앱으로 돌아올 때 지금 시각을 새로 읽는다 (복습할 단어 수·오늘 학습 수 갱신용) */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    const t = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}

export default function App() {
  const now = useNow();
  const [indexData, setIndexData] = useState<VocaIndexData | null>(null);
  const [wordsData, setWordsData] = useState<VocaWordsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<TabId>('decks');
  const [session, setSession] = useState<ActiveDeckSession | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const pendingStudyRef = useRef<{ id: string; mode: StudyMode } | null>(null);

  // 브라우저·안드로이드 뒤로가기 히스토리 스택 동기화
  const historyIdxRef = useRef(0);
  const sessionOriginIdxRef = useRef<number | null>(null);

  useEffect(() => {
    const existing = window.history.state as Partial<NavHistoryState> | null;
    if (existing?.lexikonNav && typeof existing.idx === 'number') {
      if (existing.overlay) {
        // 메뉴를 연 채로 새로고침한 경우: 메뉴 표시만 지운다
        window.history.replaceState({ ...existing, overlay: undefined }, '');
      }
      historyIdxRef.current = existing.idx;
      if (existing.tab) setTab(asTab(existing.tab));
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
      const st = e.state as Partial<NavHistoryState> | null;
      // 화면은 그대로이고 위에 떠 있던 창만 닫힌 경우
      if (st?.lexikonNav && st.idx === historyIdxRef.current) return;
      stopSpeaking();
      if (st?.lexikonNav) {
        const nextIdx = typeof st.idx === 'number' ? st.idx : 0;
        historyIdxRef.current = nextIdx;
        setTab(asTab(st.tab));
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
    markSeen,
    setQuickStatus,
    toggleStar,
    resetProgress,
  } = useVocaStore();
  const progressRef = useRef(state.progress);
  progressRef.current = state.progress;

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
    const restored = sessionFromId(indexData, progressRef.current, pending.id, pending.mode);
    if (restored) launchSession(restored);
  }, [indexData, launchSession]);

  const dueCount = useMemo(() => {
    const at = Math.max(now, Date.now());
    const map = wordsData?.words;
    return Object.values(state.progress).filter(
      (p) => isWordDue(p, at) && (!map || Boolean(map[p.wordId])),
    ).length;
  }, [state.progress, wordsData, now]);
  const daily = dailyStats(state, now);
  const favoriteIds = useMemo(() => {
    const map = wordsData?.words;
    return Object.values(state.progress)
      .filter((p) => p.starred && (!map || Boolean(map[p.wordId])))
      .map((p) => p.wordId);
  }, [state.progress, wordsData]);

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
      // 학습 방법 메뉴에서 고른 경우, 메뉴가 쌓아 둔 칸을 새 화면으로 바꿔 끼운다
      const url = buildNavHash(tab, nextSession);
      if ((window.history.state as Partial<NavHistoryState> | null)?.overlay) {
        window.history.replaceState(nextState, '', url);
      } else {
        window.history.pushState(nextState, '', url);
      }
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
      <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col items-center justify-center px-8 text-center">
        <p className="text-lg font-bold">단어장을 불러오지 못했어요</p>
        <p className="mt-1.5 text-sm text-muted">
          인터넷 연결을 확인하고 다시 시도해 주세요. 암기 기록은 그대로 있어요.
        </p>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          다시 불러오기
        </Button>
      </div>
    );
  }

  if (!indexData || !wordsData) {
    return (
      <div
        role="status"
        className="mx-auto flex min-h-dvh max-w-[480px] flex-col items-center justify-center gap-4"
      >
        <img src="/icons/icon-192.png" alt="" width={72} height={72} />
        <span className="text-sm font-semibold text-muted">단어장을 펼치는 중이에요</span>
      </div>
    );
  }

  const isDark = state.settings.darkMode;

  return (
    <div className="mx-auto min-h-dvh max-w-[480px] bg-paper text-ink">
      {/* 학습 화면이나 설정이 떠 있을 때는 뒤쪽 화면이 눌리거나 읽히지 않게 한다 */}
      <div inert={Boolean(session) || settingsOpen}>
        <header className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center justify-between bg-paper/95 pt-[env(safe-area-inset-top)] pr-2 pl-5 backdrop-blur-sm">
          <h1 className={tab === 'decks' ? 'headword text-[1.5rem]' : 'text-xl font-extrabold'}>
            {tab === 'decks' ? 'Lexikon' : tab === 'srs' ? '복습' : '검색'}
          </h1>
          <div className="flex items-center">
            <IconButton
              label={isDark ? '밝은 화면으로' : '어두운 화면으로'}
              onClick={() => updateSettings({ darkMode: !isDark })}
            >
              {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </IconButton>
            <IconButton label="설정" onClick={() => setSettingsOpen(true)}>
              <Settings className="h-5 w-5" />
            </IconButton>
          </div>
        </header>

        <main className="pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
          {tab === 'decks' && (
            <DecksView
              indexData={indexData}
              state={state}
              daily={daily}
              dueCount={dueCount}
              favoriteIds={favoriteIds}
              onSelectVolume={selectVolume}
              onLaunchSession={launchSession}
              onOpenReview={() => navigateTab('srs')}
            />
          )}

          {tab === 'srs' && (
            <SrsHubView
              wordsMap={wordsData.words}
              state={state}
              now={now}
              streak={daily.streak}
              favoriteIds={favoriteIds}
              onLaunchSession={launchSession}
              onOpenDecks={() => navigateTab('decks')}
            />
          )}

          {tab === 'search' && (
            <SearchView wordsMap={wordsData.words} state={state} onToggleStar={toggleStar} />
          )}
        </main>

        <nav
          aria-label="단어장 메뉴"
          className="fixed right-0 bottom-0 left-0 z-30 mx-auto grid max-w-[480px] grid-cols-3 border-t border-line bg-card pb-[env(safe-area-inset-bottom)]"
        >
          <NavTab active={tab === 'decks'} label="목차" icon={BookOpen} onClick={() => navigateTab('decks')} />
          <NavTab
            active={tab === 'srs'}
            label="복습"
            icon={History}
            count={dueCount}
            onClick={() => navigateTab('srs')}
          />
          <NavTab active={tab === 'search'} label="검색" icon={Search} onClick={() => navigateTab('search')} />
        </nav>
      </div>

      {settingsOpen && (
        <SettingsSheet
          state={state}
          onUpdateSettings={updateSettings}
          onImportState={importState}
          onResetProgress={resetProgress}
          onClose={closeSettings}
        />
      )}

      {/* 화면을 덮는 학습 화면 */}
      {session?.mode === 'list' && (
        <HideMaskList
          key={session.id}
          session={session}
          wordsMap={sessionWordsMap ?? wordsData.words}
          state={state}
          onSwitchMode={switchSessionMode}
          onSetStatus={setQuickStatus}
          onToggleStar={toggleStar}
          onUpdateSettings={updateSettings}
          onClose={closeSession}
        />
      )}

      {(session?.mode === 'swipe' || session?.mode === 'blink') && (
        <SwipeCards
          key={session.id}
          autoStart={session.mode === 'blink'}
          session={session}
          wordsMap={sessionWordsMap ?? wordsData.words}
          state={state}
          onSwitchMode={switchSessionMode}
          onSeen={markSeen}
          onToggleStar={toggleStar}
          onUpdateSettings={updateSettings}
          onClose={closeSession}
        />
      )}

      {(session?.mode === 'quiz' || session?.mode === 'cloze' || session?.mode === 'match') && (
        <QuizModes
          key={`${session.id}-${session.mode}`}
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
  icon: React.ElementType;
  count?: number;
  onClick: () => void;
}> = ({ active, label, icon: Icon, count = 0, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-current={active ? 'page' : undefined}
    aria-label={count > 0 ? `${label}, 지금 복습할 단어 ${count}개` : label}
    className={`relative flex h-16 flex-col items-center justify-center gap-1 transition-colors active:bg-subtle ${
      active ? 'text-ink' : 'text-muted'
    }`}
  >
    {active && <span className="absolute top-0 left-1/2 h-1 w-9 -translate-x-1/2 rounded-b-[4px] bg-ink" />}
    <span className="relative">
      <Icon className="h-[1.375rem] w-[1.375rem]" strokeWidth={active ? 2.3 : 1.9} />
      {count > 0 && (
        <span className="absolute -top-1.5 left-4 min-w-[1.125rem] rounded-full bg-primary px-1 ring-2 ring-card text-center text-[0.6875rem] leading-[1.125rem] font-bold text-on-primary">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </span>
    <span className="text-xs font-bold">{label}</span>
  </button>
);
