import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { deckLabel, meaningVariants } from '../lib/senses';
import type { WordEntry } from '../types/voca';

/** 다른 권·절 단어장에 다른 뜻으로 실린 경우 접어 두었다가 펼쳐 보여 준다 */
export const OtherMeanings: React.FC<{ word: WordEntry; className?: string }> = ({
  word,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const variants = meaningVariants(word);
  if (variants.length === 0) return null;
  return (
    <div className={className}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--muted)] hover:text-[var(--accent)]"
      >
        다른 권에서는 뜻 {variants.length}개 더
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul className="mt-1.5 space-y-1 border-l-2 border-[var(--line)] pl-2.5">
          {variants.map((v) => (
            <li key={v.meaning} className="text-[12.5px] leading-snug text-[var(--ink-soft)]">
              <span className="font-bold">{v.meaning}</span>{' '}
              <span className="font-mono-num text-[10.5px] text-[var(--muted)]">
                {v.pos} · {v.decks.slice(0, 3).map(deckLabel).join(', ')}
                {v.decks.length > 3 ? ` 외 ${v.decks.length - 3}곳` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** "N권 출현" 표시를 누르면 무슨 뜻인지 짧게 알려 준다 */
export const FreqBadge: React.FC<{ freq: number; total?: number; className?: string }> = ({
  freq,
  total = 15,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        setOpen((o) => !o);
      }}
      title={`교재 ${total}권 중 ${freq}권에 나온 단어`}
      className={`font-mono-num font-semibold text-[var(--accent)] ${className}`}
    >
      {open ? `교재 ${total}권 중 ${freq}권에 나온 단어` : `${freq}권 출현`}
    </button>
  );
};
