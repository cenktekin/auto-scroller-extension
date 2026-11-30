import React from 'react';
import type { ReaderSettings } from '../../types';
import { Slider } from '../Slider';
import { ColorButton } from '../ColorButton';

const NEON_COLORS = ['#00ffff', '#39ff14', '#ff00ff', '#ff3366', '#fdda0d'];

interface LineTabProps {
  settings: ReaderSettings;
  onChange: (update: Partial<ReaderSettings>) => void;
}

const LineTab: React.FC<LineTabProps> = ({ settings, onChange }) => (
  <div className="tab-panel space-y-4">
    <Slider
      label="Thickness"
      min={1}
      max={50}
      value={settings.lineThickness}
      onChange={(e) => onChange({ lineThickness: parseInt(e.target.value, 10) })}
      unit="px"
    />
    <Slider
      label="Opacity"
      min={0}
      max={100}
      value={settings.lineOpacity}
      onChange={(e) => onChange({ lineOpacity: parseInt(e.target.value, 10) })}
      unit="%"
    />
    <Slider
      label="Position"
      min={10}
      max={90}
      value={settings.focusLinePosition}
      onChange={(e) => onChange({ focusLinePosition: parseInt(e.target.value, 10) })}
      unit="%"
    />
    <div>
      <h3 className="text-sm font-medium text-gray-300 mb-2">Color</h3>
      <div className="flex justify-around items-center">
        {NEON_COLORS.map((color) => (
          <ColorButton
            key={color}
            color={color}
            isSelected={settings.lineColor === color}
            onClick={() => onChange({ lineColor: color })}
          />
        ))}
      </div>
    </div>
  </div>
);

export default LineTab;
