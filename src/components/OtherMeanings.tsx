import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { deckLabel, meaningVariants } from '../lib/senses';
import { posLabel } from '../lib/pos';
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
        className="-my-1.5 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-muted"
      >
        다른 권에 실린 뜻 {variants.length}개
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul className="mt-1 space-y-2 rounded-xl bg-subtle px-3.5 py-3">
          {variants.map((v) => (
            <li key={v.meaning} className="text-sm leading-snug">
              <span className="font-bold text-ink">{v.meaning}</span>
              <span className="mt-0.5 block text-xs text-muted">
                {posLabel(v.pos)} · {v.decks.slice(0, 3).map(deckLabel).join(', ')}
                {v.decks.length > 3 ? ` 외 ${v.decks.length - 3}곳` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** "15권 중 3권": 교재 몇 권에 나온 단어인지 */
export const FreqLabel: React.FC<{ freq: number; className?: string }> = ({ freq, className = '' }) =>
  freq >= 2 ? (
    <span className={`font-semibold whitespace-nowrap ${className}`}>15권 중 {freq}권</span>
  ) : null;
