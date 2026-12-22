import React from 'react';

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement>;

/** 화면을 덮는 학습 화면의 바깥 틀 */
export const StudyFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="fixed inset-0 z-50 mx-auto flex max-w-[480px] flex-col bg-paper text-ink">
    {children}
  </div>
);

const BUTTON_TONE = {
  primary: 'bg-primary text-on-primary',
  plain: 'border border-line bg-card text-ink active:bg-subtle',
  danger: 'bg-accent text-paper',
};

export const Button: React.FC<ButtonProps & { tone?: keyof typeof BUTTON_TONE }> = ({
  tone = 'primary',
  className = '',
  children,
  ...rest
}) => (
  <button
    type="button"
    className={`inline-flex min-h-[3.25rem] items-center justify-center gap-2 rounded-[14px] px-4 text-base font-bold transition-[transform,background-color,opacity] active:scale-[0.985] disabled:opacity-40 ${BUTTON_TONE[tone]} ${className}`}
    {...rest}
  >
    {children}
  </button>
);

/** 아이콘만 있는 버튼. 누르는 자리는 항상 44px 이상 */
export const IconButton: React.FC<ButtonProps & { label: string }> = ({
  label,
  className = 'text-soft',
  children,
  ...rest
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors active:bg-subtle disabled:opacity-30 ${className}`}
    {...rest}
  >
    {children}
  </button>
);

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  className = '',
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`flex h-11 rounded-[13px] bg-subtle p-1 ${className}`}>
      {options.map(([id, text]) => {
        const active = id === value;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={`relative flex-1 rounded-[10px] px-2.5 text-sm font-bold whitespace-nowrap transition-colors after:absolute after:-inset-y-1 after:inset-x-0 ${
              active ? 'bg-raised text-ink shadow-[0_1px_2px_rgb(0_0_0/0.12)]' : 'text-soft'
            }`}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

export const Chip: React.FC<ButtonProps & { active?: boolean }> = ({
  active = false,
  className = '',
  children,
  ...rest
}) => (
  <button
    type="button"
    aria-pressed={active}
    className={`relative inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors after:absolute after:-inset-y-1 after:inset-x-0 disabled:opacity-40 ${
      active ? 'border-primary bg-primary text-on-primary' : 'border-line bg-card text-soft active:bg-subtle'
    } ${className}`}
    {...rest}
  >
    {children}
  </button>
);

export const Switch: React.FC<{ on: boolean; label: string; onClick: () => void }> = ({
  on,
  label,
  onClick,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    onClick={onClick}
    className="relative h-8 w-[3.25rem] shrink-0 rounded-full transition-colors after:absolute after:-inset-2"
    style={{ backgroundColor: on ? 'var(--green)' : 'var(--subtle)', boxShadow: on ? undefined : 'inset 0 0 0 1.5px var(--muted)' }}
  >
    <span
      className="absolute top-1 left-1 h-6 w-6 rounded-full transition-transform"
      style={{
        transform: on ? 'translateX(1.25rem)' : 'none',
        backgroundColor: on ? 'var(--card)' : 'var(--muted)',
      }}
    />
  </button>
);

export const ProgressBar: React.FC<{
  value: number;
  max: number;
  label?: string;
  tone?: 'green' | 'ink' | 'accent';
  className?: string;
}> = ({ value, max, label, tone = 'green', className = 'h-1.5' }) => {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div
      role={label ? 'progressbar' : undefined}
      aria-label={label}
      aria-valuenow={label ? value : undefined}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? max : undefined}
      className={`overflow-hidden rounded-full bg-subtle ${className}`}
    >
      <div
        className="h-full rounded-full transition-[width] duration-300"
        style={{ width: `${pct}%`, backgroundColor: `var(--${tone})` }}
      />
    </div>
  );
};
