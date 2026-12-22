/**
 * 교재 단어장의 품사 표기([n. U], [v. / n.], [v. (p.p. stacked)] …)를
 * 화면에 보여 줄 한국어 이름과, 퀴즈·검색에서 쓸 묶음으로 바꾼다.
 */

export type PosGroup =
  | 'n'
  | 'v'
  | 'adj'
  | 'adv'
  | 'prep'
  | 'conj'
  | 'pron'
  | 'phr'
  | 'etc';

const HEAD_LABEL: Record<string, string> = {
  n: '명사',
  v: '동사',
  vi: '자동사',
  vt: '타동사',
  adj: '형용사',
  adv: '부사',
  prep: '전치사',
  conj: '접속사',
  pron: '대명사',
  det: '한정사',
  aux: '조동사',
  num: '수사',
  corr: '상관접속사',
  phr: '숙어',
  idiom: '숙어',
  gram: '문법',
  pp: '분사',
};

const PHRASE_LABEL: Record<string, string> = {
  n: '명사구',
  v: '동사구',
  vi: '동사구',
  adj: '형용사구',
  adv: '부사구',
  prep: '전치사구',
  conj: '접속사구',
};

interface PosPart {
  head: string;
  phrase: boolean;
  phrasalVerb: boolean;
  uncountable: boolean;
  plural: boolean;
}

function parsePos(pos: string): PosPart[] {
  const body = pos
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[[\]]/g, ' ')
    .replace(/p\.\s*p\./g, 'pp.');
  const parts: PosPart[] = [];
  for (const raw of body.split(/[/,]/)) {
    const words = raw.match(/[a-z]+/g);
    if (!words) continue;
    let head = words[0];
    if (head === 'v' && words[1] === 'i') head = 'vi';
    if (head === 'v' && words[1] === 't') head = 'vt';
    if (!(head in HEAD_LABEL)) continue;
    parts.push({
      head,
      phrase: words.includes('phr') || head === 'idiom',
      phrasalVerb: head === 'phr' && words.includes('v'),
      uncountable: words.includes('u') && !words.includes('c'),
      plural: words.includes('pl'),
    });
  }
  return parts;
}

/** 화면에 보여 줄 품사 이름. 예: [n. U] → "명사(불가산)", [v./n.] → "동사·명사" */
export function posLabel(pos: string, options: { detail?: boolean } = {}): string {
  const labels = parsePos(pos).map((p) => {
    if (p.phrasalVerb) return '구동사';
    if (p.phrase && p.head !== 'phr' && p.head !== 'idiom') {
      return PHRASE_LABEL[p.head] ?? HEAD_LABEL[p.head];
    }
    const label = HEAD_LABEL[p.head];
    if (options.detail && p.head === 'n' && p.uncountable) return `${label}(불가산)`;
    if (options.detail && p.head === 'n' && p.plural) return `${label}(복수형)`;
    return label;
  });
  return [...new Set(labels)].join('·');
}

function groupOf(p: PosPart): PosGroup {
  if (p.phrasalVerb) return 'v';
  switch (p.head) {
    case 'n':
    case 'num':
      return 'n';
    case 'v':
    case 'vi':
    case 'vt':
    case 'aux':
      return 'v';
    case 'adj':
    case 'pp':
      return 'adj';
    case 'adv':
      return 'adv';
    case 'prep':
      return 'prep';
    case 'conj':
    case 'corr':
      return 'conj';
    case 'pron':
    case 'det':
      return 'pron';
    case 'phr':
    case 'idiom':
      return 'phr';
    default:
      return 'etc';
  }
}

/** 퀴즈 보기를 고를 때 쓰는 대표 품사 묶음 */
export function posGroup(pos: string): PosGroup {
  const first = parsePos(pos)[0];
  return first ? groupOf(first) : 'etc';
}

/** 검색 거르개: 명사·동사…는 그 품사가 하나라도 들어 있으면, 숙어는 여러 단어 표현이면 맞는 것으로 본다 */
export function matchesPosFilter(pos: string, filter: PosGroup): boolean {
  const parts = parsePos(pos);
  if (filter === 'phr') return parts.some((p) => p.phrase || p.head === 'phr');
  return parts.some((p) => groupOf(p) === filter);
}
