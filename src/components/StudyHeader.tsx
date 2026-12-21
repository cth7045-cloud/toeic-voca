import React from 'react';
import { ArrowLeft } from 'lucide-react';
import type { ActiveDeckSession, StudyMode } from '../types/voca';

const MODES: { id: StudyMode; label: string }[] = [
  { id: 'swipe', label: '카드' },
  { id: 'list', label: '목록' },
  { id: 'blink', label: '깜빡이' },
  { id: 'quiz', label: '퀴즈' },
  { id: 'cloze', label: '빈칸' },
  { id: 'match', label: '짝' },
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
}) => (
  <div className="shrink-0 border-b border-[var(--line)] bg-[var(--paper)]">
    <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-2">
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
    </div>

    {onSwitchMode && (
      <div className="grid grid-cols-6 px-3">
        {MODES.map((m) => {
          const active = session.mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSwitchMode(m.id)}
              className={`relative py-2 text-center text-[12px] font-bold transition-colors ${
                active ? 'text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink-soft)]'
              }`}
            >
              {m.label}
              {active && (
                <span className="absolute right-2 bottom-0 left-2 h-[2px] bg-[var(--accent)]" />
              )}
            </button>
          );
        })}
      </div>
    )}
  </div>
);
