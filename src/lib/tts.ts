import type { AccentCode } from '../types/voca';

const LANG_MAP: Record<AccentCode, string> = {
  US: 'en-US',
  UK: 'en-GB',
  AU: 'en-AU',
};

export const ACCENT_META: Record<AccentCode, { code: AccentCode; ko: string }> = {
  US: { code: 'US', ko: '미국식' },
  UK: { code: 'UK', ko: '영국식' },
  AU: { code: 'AU', ko: '호주식' },
};

let seqCounter = 0;

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function selectVoice(accent: AccentCode): SpeechSynthesisVoice | null {
  if (!isSpeechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const target = LANG_MAP[accent].toLowerCase();
  const exact = voices.filter((v) => v.lang.toLowerCase().replace('_', '-') === target);
  const pool = exact.length ? exact : voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  if (!pool.length) return null;
  const preferred = pool.find((v) => /(google|aria|jenny|samantha|daniel|zira|karen)/i.test(v.name));
  return preferred || pool[0];
}

export function stopSpeaking(): void {
  seqCounter += 1;
  if (isSpeechSupported()) {
    window.speechSynthesis.cancel();
  }
}

export function speakWord(
  text: string,
  options: {
    accent?: AccentCode;
    rate?: number;
    langOverride?: string;
    onStart?: () => void;
    onEnd?: () => void;
  } = {},
): Promise<void> {
  const { accent = 'US', rate = 1.0, langOverride, onStart, onEnd } = options;
  const clean = text.replace(/\([^)]*\)/g, '').replace(/_{3,}/g, 'blank').trim();
  if (!clean) {
    onEnd?.();
    return Promise.resolve();
  }

  stopSpeaking();
  const mySeq = seqCounter;

  return new Promise((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      if (mySeq === seqCounter) onEnd?.();
      resolve();
    };

    if (!isSpeechSupported()) {
      onStart?.();
      window.setTimeout(done, 700);
      return;
    }

    const utt = new SpeechSynthesisUtterance(clean);
    utt.lang = langOverride || LANG_MAP[accent];
    utt.rate = rate;
    if (!langOverride) {
      const voice = selectVoice(accent);
      if (voice) utt.voice = voice;
    }

    utt.onstart = () => {
      if (mySeq === seqCounter) onStart?.();
    };
    utt.onend = done;
    utt.onerror = done;

    onStart?.();
    window.speechSynthesis.speak(utt);

    // 무음/헤드리스 안전 타임아웃
    const fallbackMs = Math.max(1200, Math.min(9000, (clean.length * 85) / rate));
    window.setTimeout(() => {
      if (!finished && mySeq === seqCounter && !window.speechSynthesis.speaking) {
        done();
      }
    }, fallbackMs);
  });
}
