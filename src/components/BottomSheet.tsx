import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { useBackClose } from '../lib/useBackClose';
import { IconButton } from './ui';

/** 아래에서 올라오는 창. 바깥 누르기·닫기·Esc·휴대폰 뒤로가기로 닫힌다 */
export const BottomSheet: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({
  title,
  onClose,
  children,
}) => {
  useBackClose(true, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        aria-label={`${title} 닫기`}
        onClick={onClose}
        className="animate-fade-in absolute inset-0 bg-black/45"
      />
      <div className="animate-sheet-up relative max-h-[92dvh] w-full max-w-[480px] overflow-y-auto overscroll-contain rounded-t-3xl bg-paper px-4 pb-[max(2rem,env(safe-area-inset-bottom))] text-ink">
        <div className="sticky top-0 z-10 -mx-4 flex h-16 items-center justify-between bg-paper pr-2 pl-5">
          <h2 className="text-xl font-extrabold">{title}</h2>
          <IconButton label="닫기" onClick={onClose}>
            <X className="h-5 w-5" />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  );
};

export const Group: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="mt-6">
    <h3 className="px-1 text-sm font-bold text-muted">{title}</h3>
    <div className="mt-2 divide-y divide-line rounded-[20px] border border-line bg-card px-4">
      {children}
    </div>
  </section>
);

export const Row: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({
  label,
  hint,
  children,
}) => (
  <div className="flex min-h-[3.75rem] items-center justify-between gap-4 py-3">
    <div className="min-w-0">
      <p className="text-base font-semibold">{label}</p>
      {hint && <p className="mt-0.5 text-[0.8125rem] leading-snug text-muted">{hint}</p>}
    </div>
    {children}
  </div>
);

export const Stack: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({
  label,
  hint,
  children,
}) => (
  <div className="py-3.5">
    <p className="text-base font-semibold">{label}</p>
    {hint && <p className="mt-0.5 text-[0.8125rem] leading-snug text-muted">{hint}</p>}
    <div className="mt-2.5">{children}</div>
  </div>
);
