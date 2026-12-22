import React from 'react';
import { ACCENT_META } from '../lib/tts';
import type { AccentCode, VocaSettings } from '../types/voca';
import { BottomSheet, Row, Stack } from './BottomSheet';
import { MASK_OPTIONS } from './HideMaskList';
import { Segmented, Switch } from './ui';

const ACCENTS = (['US', 'UK', 'AU'] as AccentCode[]).map((a) => [a, ACCENT_META[a].ko] as const);
const PAUSES = [
  [1, '1초'],
  [1.5, '1.5초'],
  [2.5, '2.5초'],
  [4, '4초'],
] as const;

/** 카드 화면의 '보기' 창: 가리기, 못 외운 단어만, 발음, 자동 넘김 속도 */
export const CardViewSheet: React.FC<{
  settings: VocaSettings;
  remaining: number;
  onlyUnmemorized: boolean;
  onToggleFilter: () => void;
  onUpdateSettings: (patch: Partial<VocaSettings>) => void;
  onClose: () => void;
}> = ({ settings, remaining, onlyUnmemorized, onToggleFilter, onUpdateSettings, onClose }) => (
  <BottomSheet title="카드 보기" onClose={onClose}>
    <div className="divide-y divide-line rounded-[20px] border border-line bg-card px-4">
      <Stack label="덮개로 가릴 곳">
        <Segmented
          label="덮개로 가릴 곳"
          options={MASK_OPTIONS}
          value={settings.cardMask}
          onChange={(cardMask) => onUpdateSettings({ cardMask })}
        />
      </Stack>
      <Row
        label="못 외운 단어만"
        hint={remaining > 0 || onlyUnmemorized ? `퀴즈에서 아직 못 맞힌 ${remaining.toLocaleString()}개만 넘겨요.` : '이 단어장은 모두 외웠어요.'}
      >
        {(remaining > 0 || onlyUnmemorized) && (
          <Switch on={onlyUnmemorized} label="못 외운 단어만" onClick={onToggleFilter} />
        )}
      </Row>
      <Stack label="영어 억양">
        <Segmented
          label="영어 억양"
          options={ACCENTS}
          value={settings.accent}
          onChange={(accent) => onUpdateSettings({ accent })}
        />
      </Stack>
      <Stack label="자동 넘김 속도" hint="단어를 읽은 뒤 뜻이 나오기까지 기다리는 시간이에요.">
        <Segmented
          label="자동 넘김 속도"
          options={PAUSES}
          value={settings.blinkPauseSec as (typeof PAUSES)[number][0]}
          onChange={(blinkPauseSec) => onUpdateSettings({ blinkPauseSec })}
        />
      </Stack>
      <Row label="자동 넘김에서 예문도 읽기">
        <Switch
          on={settings.blinkReadExample}
          label="자동 넘김에서 예문도 읽기"
          onClick={() => onUpdateSettings({ blinkReadExample: !settings.blinkReadExample })}
        />
      </Row>
    </div>
  </BottomSheet>
);
