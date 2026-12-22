import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  GalleryHorizontalEnd,
  LayoutList,
  Link2,
  ListChecks,
  PanelRightOpen,
  TextCursorInput,
  X,
} from 'lucide-react';
import { useBackClose } from '../lib/useBackClose';
import type { ActiveDeckSession, StudyMode } from '../types/voca';
import { IconButton } from './ui';

const MODES: { id: StudyMode; label: string; desc: string; icon: React.ElementType }[] = [
  { id: 'swipe', label: '카드', desc: '한 장씩 넘기며 외우기, 자동 넘김', icon: GalleryHorizontalEnd },
  { id: 'list', label: '목록', desc: '전체 단어를 한눈에, 가리고 확인', icon: LayoutList },
  { id: 'quiz', label: '퀴즈', desc: '맞히면 외운 단어로, 뜻·단어·듣기', icon: ListChecks },
  { id: 'cloze', label: '빈칸', desc: '예문 빈칸에 알맞은 단어 고르기', icon: TextCursorInput },
  { id: 'match', label: '짝맞추기', desc: '단어와 뜻을 짝지어 없애기', icon: Link2 },
];

interface StudyHeaderProps {
  session: ActiveDeckSession;
  rightText?: string;
  /** 0~1. 넣으면 제목 줄 아래에 진행선을 그린다 */
  progress?: number;
  progressTone?: 'primary' | 'accent';
  onSwitchMode?: (mode: StudyMode) => void;
  onClose: () => void;
}

export const StudyHeader: React.FC<StudyHeaderProps> = ({
  session,
  rightText,
  progress,
  progressTone = 'primary',
  onSwitchMode,
  onClose,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuShown, setMenuShown] = useState(false);
  const [mounted, setMounted] = useState(false);
  const currentMode = session.mode === 'blink' ? 'swipe' : session.mode;
  const current = MODES.find((m) => m.id === currentMode);

  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useBackClose(menuOpen, closeMenu);

  // 열 때는 한 프레임 뒤에 밀어 넣고, 닫을 때는 미끄러져 나간 뒤에 없앤다
  useEffect(() => {
    if (menuOpen) {
      setMounted(true);
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setMenuShown(true));
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    }
    setMenuShown(false);
    const t = window.setTimeout(() => setMounted(false), 240);
    return () => window.clearTimeout(t);
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen, closeMenu]);

  return (
    <div className="shrink-0 pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center gap-1 pr-3 pl-1.5">
        <IconButton label="나가기" onClick={onClose} className="text-ink">
          <ArrowLeft className="h-[1.375rem] w-[1.375rem]" />
        </IconButton>

        <h2 className="min-w-0 flex-1 truncate text-base font-bold">{session.title}</h2>

        {rightText && (
          <span className="shrink-0 px-1.5 text-sm font-semibold text-muted">{rightText}</span>
        )}

        {onSwitchMode && (
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label={`학습 방법 바꾸기. 지금은 ${current?.label ?? '학습'}`}
            aria-expanded={menuOpen}
            className="relative inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-line bg-card px-3 text-sm font-bold whitespace-nowrap text-ink after:absolute after:-inset-1 active:bg-subtle"
          >
            {current?.label ?? '학습'}
            <PanelRightOpen className="h-4 w-4 text-muted" />
          </button>
        )}
      </div>

      <div className="h-[3px] bg-subtle">
        {progress !== undefined && (
          <div
            className="h-full rounded-r-full transition-[width] duration-200"
            style={{
              width: `${Math.max(0, Math.min(1, progress)) * 100}%`,
              backgroundColor: `var(--${progressTone})`,
            }}
          />
        )}
      </div>

      {onSwitchMode && mounted && (
        <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="학습 방법">
          <button
            type="button"
            aria-label="닫기"
            onClick={closeMenu}
            className="absolute inset-0 bg-black/45 transition-opacity duration-200"
            style={{ opacity: menuShown ? 1 : 0 }}
          />
          <div
            className="absolute top-0 right-0 bottom-0 flex w-[min(82vw,320px)] flex-col rounded-l-3xl bg-paper text-ink transition-transform duration-[240ms]"
            style={{
              transform: menuShown ? 'translateX(0)' : 'translateX(100%)',
              transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <div className="flex items-center justify-between pt-[max(0.75rem,env(safe-area-inset-top))] pr-2 pb-1 pl-6">
              <p className="text-lg font-extrabold">학습 방법</p>
              <IconButton label="닫기" onClick={closeMenu}>
                <X className="h-5 w-5" />
              </IconButton>
            </div>
            <div className="space-y-1.5 overflow-y-auto px-3 pt-1 pb-6">
              {MODES.map((m) => {
                const active = currentMode === m.id;
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-current={active ? 'true' : undefined}
                    onClick={() => {
                      closeMenu();
                      if (!active) onSwitchMode(m.id);
                    }}
                    className={`flex min-h-[4.25rem] w-full items-center gap-3.5 rounded-2xl px-4 py-3 text-left transition-colors ${
                      active ? 'bg-card shadow-card' : 'active:bg-subtle'
                    }`}
                  >
                    <Icon className={`h-5 w-5 shrink-0 ${active ? 'text-ink' : 'text-muted'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-bold">{m.label}</span>
                      <span className="mt-0.5 block text-[0.8125rem] leading-snug text-muted">{m.desc}</span>
                    </span>
                    {active && <Check className="h-5 w-5 shrink-0 text-ink" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
