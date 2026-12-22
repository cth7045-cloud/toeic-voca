import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { ActiveDeckSession, StudyMode } from '../types/voca';
import { StudyHeader } from './StudyHeader';
import { Button, StudyFrame } from './ui';

interface Stat {
  label: string;
  value: string;
  tone?: 'ink' | 'green' | 'accent';
}

/** 카드·퀴즈·빈칸·짝맞추기를 끝냈을 때 */
export const StudyDone: React.FC<{
  session: ActiveDeckSession;
  headline: string;
  /** 결과 아래 한 줄 설명 */
  note?: string;
  stats: Stat[];
  primary?: { label: string; onClick: () => void };
  secondary?: { label: string; onClick: () => void };
  retryLabel?: string;
  onRetry?: () => void;
  onSwitchMode?: (mode: StudyMode) => void;
  onClose: () => void;
}> = ({
  session,
  headline,
  note,
  stats,
  primary,
  secondary,
  retryLabel = '처음부터 다시',
  onRetry,
  onSwitchMode,
  onClose,
}) => (
  <StudyFrame>
    <StudyHeader session={session} rightText="끝" progress={1} onSwitchMode={onSwitchMode} onClose={onClose} />
    <div className="flex flex-1 flex-col justify-center overflow-y-auto px-6 py-8">
      <h2 className="text-[2rem] leading-tight font-extrabold tracking-[-0.02em]">{headline}</h2>
      <p className="mt-1.5 text-[0.9375rem] text-muted">{session.title}</p>

      <dl
        className={`mt-7 grid divide-x divide-line rounded-[20px] border border-line bg-card py-5 ${
          stats.length > 2 ? 'grid-cols-3' : 'grid-cols-2'
        }`}
      >
        {stats.map((st) => (
          <div
            key={st.label}
            className={`flex flex-col-reverse justify-end gap-1.5 ${stats.length > 2 ? 'px-3.5' : 'px-5'}`}
          >
            <dt className="text-[0.8125rem] leading-snug font-medium text-muted">{st.label}</dt>
            <dd
              className={`leading-none font-extrabold whitespace-nowrap ${
                stats.length > 2 ? 'text-[1.375rem] tracking-[-0.02em]' : 'text-[1.75rem]'
              }`}
              style={{ color: `var(--${st.tone ?? 'ink'})` }}
            >
              {st.value}
            </dd>
          </div>
        ))}
      </dl>
      {note && <p className="mt-4 text-[0.9375rem] leading-relaxed text-soft">{note}</p>}
    </div>
    <div className="shrink-0 space-y-2.5 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      {primary && (
        <Button className="w-full" onClick={primary.onClick}>
          {primary.label}
        </Button>
      )}
      {secondary && (
        <Button tone="plain" className="w-full" onClick={secondary.onClick}>
          {secondary.label}
        </Button>
      )}
      <div className="flex gap-2.5">
        {onRetry && (
          <Button tone="plain" className="flex-1" onClick={onRetry}>
            <RotateCcw className="h-[1.125rem] w-[1.125rem]" /> {retryLabel}
          </Button>
        )}
        <Button tone={primary ? 'plain' : 'primary'} className="flex-1" onClick={onClose}>
          나가기
        </Button>
      </div>
    </div>
  </StudyFrame>
);
