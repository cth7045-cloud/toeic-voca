import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Menu, X } from 'lucide-react';
import type { ActiveDeckSession, StudyMode } from '../types/voca';

const MODES: { id: StudyMode; label: string; desc: string }[] = [
  { id: 'swipe', label: '카드', desc: '한 장씩 넘기며 외우기, 자동 넘김' },
  { id: 'list', label: '목록', desc: '전체 단어를 한눈에, 가리고 확인' },
  { id: 'quiz', label: '퀴즈', desc: '뜻·단어·듣기 4지선다' },
  { id: 'cloze', label: '빈칸', desc: '예문 빈칸에 알맞은 단어 고르기' },
  { id: 'match', label: '짝', desc: '단어와 뜻 짝맞추기' },
];

interface StudyHeaderProps {
  session: ActiveDeckSession;
  rightText?: string;
  onSwitchMode?: (mode: StudyMode) => void;
  onClose: () => void;
}

export const StudyHeader: React.FC<StudyHeaderProps> = ({
  session,
  rightText,
  onSwitchMode,
  onClose,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuShown, setMenuShown] = useState(false);
  const current = MODES.find((m) => m.id === session.mode);

  // 열 때는 한 프레임 뒤에 밀어 넣고, 닫을 때는 미끄러져 나간 뒤에 없앤다
  useEffect(() => {
    if (menuOpen) {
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
    return undefined;
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (menuOpen) {
      setMounted(true);
      return undefined;
    }
    const t = window.setTimeout(() => setMounted(false), 240);
    return () => window.clearTimeout(t);
  }, [menuOpen]);

  return (
    <div className="shrink-0 border-b border-[var(--line)] bg-[var(--paper)]">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="목차로 돌아가기"
          className="flex items-center gap-1 text-[13px] font-bold text-[var(--ink-soft)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        <h2 className="min-w-0 flex-1 truncate text-[14.5px] font-bold text-[var(--ink)]">
          {session.title}
        </h2>

        {rightText && (
          <span className="font-mono-num shrink-0 text-[12px] font-medium text-[var(--muted)]">
            {rightText}
          </span>
        )}

        {onSwitchMode && (
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="학습 방법 바꾸기"
            aria-expanded={menuOpen}
            className="inline-flex shrink-0 items-center gap-1.5 border border-[var(--line-strong)] px-2 py-1 text-[12px] font-bold text-[var(--ink)] hover:bg-[var(--subtle)]"
          >
            {current?.label ?? '학습'}
            <Menu className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {onSwitchMode && mounted && (
        <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="학습 방법">
          <button
            type="button"
            aria-label="닫기"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-black/35 transition-opacity duration-200"
            style={{ opacity: menuShown ? 1 : 0 }}
          />
          <div
            className="absolute top-0 right-0 bottom-0 flex w-[min(78vw,300px)] flex-col border-l-2 border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)] transition-transform duration-[240ms]"
            style={{
              transform: menuShown ? 'translateX(0)' : 'translateX(100%)',
              transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <div className="flex items-center justify-between border-b border-[var(--line-strong)] px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
              <p className="text-[15px] font-extrabold">학습 방법</p>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="닫기"
                className="text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="divide-y divide-[var(--line)] overflow-y-auto">
              {MODES.map((m) => {
                const active = session.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      if (!active) onSwitchMode(m.id);
                    }}
                    className={`flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-[var(--subtle)] ${
                      active ? 'bg-[var(--subtle)]' : ''
                    }`}
                  >
                    <span>
                      <span
                        className={`block text-[15px] font-bold ${
                          active ? 'text-[var(--accent)]' : 'text-[var(--ink)]'
                        }`}
                      >
                        {m.label}
                      </span>
                      <span className="mt-0.5 block text-[11.5px] text-[var(--muted)]">{m.desc}</span>
                    </span>
                    {active && <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" />}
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
