import React from 'react';
import type { ReaderSettings } from '../../types';
import { SPEED_MAX, SPEED_MIN, SPEED_STEP } from '../../types';
import { clampSpeed } from '../../utils';
import { Slider } from '../Slider';

interface ScrollTabProps {
  settings: ReaderSettings;
  onChange: (update: Partial<ReaderSettings>) => void;
}

const ScrollTab: React.FC<ScrollTabProps> = ({ settings, onChange }) => (
  <div className="tab-panel space-y-4">
    <Slider
      label="Scroll Speed"
      min={SPEED_MIN}
      max={SPEED_MAX}
      step={SPEED_STEP}
      value={clampSpeed(settings.scrollSpeed)}
      onChange={(e) => onChange({ scrollSpeed: clampSpeed(Number(e.target.value)) })}
    />

    <div className="flex items-center justify-between">
      <span className="text-sm font-medium text-gray-300">Direction</span>
      <div className="flex gap-1">
        <button
          onClick={() => onChange({ scrollDirection: 'up' })}
          aria-pressed={settings.scrollDirection === 'up'}
          className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
            settings.scrollDirection === 'up'
              ? 'bg-cyan-500 text-white'
              : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
          }`}
        >
          ↑ Up
        </button>
        <button
          onClick={() => onChange({ scrollDirection: 'down' })}
          aria-pressed={settings.scrollDirection === 'down'}
          className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
            settings.scrollDirection === 'down'
              ? 'bg-cyan-500 text-white'
              : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
          }`}
        >
          ↓ Down
        </button>
      </div>
    </div>
  </div>
);

export default ScrollTab;
