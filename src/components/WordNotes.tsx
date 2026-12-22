import React from 'react';

interface NoteItem {
  label: string;
  value: string;
}

const KNOWN_LABELS = [
  '패러프레이징',
  '전치사',
  '파생',
  '연어',
  '동의',
  '반의',
  '혼동',
  '참고',
  '주의',
  '연음',
  '수동',
  '과거',
  '분사',
  '복수',
  '약어',
  '유사',
  '상위',
  '하위',
  '대조',
  '비교',
  '대비',
];

const LABEL_REGEX = new RegExp(`^(${KNOWN_LABELS.join('|')})(?:\\s+|(?=[A-Za-z0-9(\\[+]))(.+)$`);

export function parseWordNotes(notes: string): NoteItem[] {
  if (!notes || !notes.trim()) return [];
  const rawParts = notes
    .split(/\s*·\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  return rawParts.map((part) => {
    const match = part.match(LABEL_REGEX);
    if (match) {
      return {
        label: match[1],
        value: match[2].trim(),
      };
    }
    return {
      label: '참고',
      value: part,
    };
  });
}

/** 파생어·연어·동의어 같은 교재 메모 */
export const WordNotes: React.FC<{ notes: string }> = ({ notes }) => {
  const items = parseWordNotes(notes);
  if (items.length === 0) return null;

  return (
    <dl className="space-y-1.5">
      {items.map((item, idx) => (
        <div key={`${item.label}-${idx}`} className="flex items-baseline gap-2.5 text-sm leading-normal">
          <dt className="shrink-0 rounded-md bg-subtle px-1.5 py-px text-xs font-bold text-soft">
            {item.label}
          </dt>
          <dd className="min-w-0 flex-1 font-medium text-soft">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
};
