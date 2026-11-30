import React, { useState } from 'react';
import type { ReadingStatsResponse } from '../../types';
import { formatClock } from '../../utils';
import { ToggleButton } from '../ToggleButton';

interface ReaderTabProps {
  isContentScriptActive: boolean;
  smartSpeedEnabled: boolean;
  onToggleSmartSpeed: () => void;
  readingStats: ReadingStatsResponse;
  onApplyReadingLimit: (minutes: number) => void;
  onOpenPdfViewer: () => void;
  onOpenReaderView: () => void;
}

const ReaderTab: React.FC<ReaderTabProps> = ({
  isContentScriptActive,
  smartSpeedEnabled,
  onToggleSmartSpeed,
  readingStats,
  onApplyReadingLimit,
  onOpenPdfViewer,
  onOpenReaderView,
}) => {
  const [limitInput, setLimitInput] = useState('');
  const readingLimitSeconds = readingStats.readingLimitSeconds ?? 0;

  const applyLimit = (minutes: number) => {
    onApplyReadingLimit(minutes);
    setLimitInput('');
  };

  return (
    <div className="tab-panel space-y-3">
      {isContentScriptActive && (
        <div className="p-3 bg-gray-700/50 rounded-lg space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-gray-300">Okuma Sayacı</h3>
            {readingLimitSeconds > 0 && (
              <button
                onClick={() => applyLimit(0)}
                className="px-2 py-0.5 text-[11px] rounded bg-gray-600 text-gray-300 hover:bg-gray-500 transition-colors"
              >
                Süreyi iptal et
              </button>
            )}
          </div>
          <div className="text-center font-mono text-2xl text-cyan-400" aria-live="off">
            {formatClock(readingStats.sessionDuration)}
            {readingLimitSeconds > 0 && (
              <span className="text-gray-400 text-base"> / {formatClock(readingLimitSeconds)}</span>
            )}
          </div>
          <div className="flex gap-1 items-center">
            <input
              type="number"
              min={1}
              max={600}
              placeholder="dk"
              value={limitInput}
              onChange={(e) => setLimitInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') applyLimit(Number(limitInput)); }}
              className="w-16 px-2 py-1 text-xs bg-gray-600 border border-gray-500 rounded text-gray-100"
            />
            <button
              onClick={() => applyLimit(Number(limitInput))}
              className="px-2 py-1 text-xs rounded bg-cyan-600 hover:bg-cyan-500 text-white transition-colors"
            >
              Süre ver
            </button>
            <div className="flex gap-1 ml-auto">
              {[15, 30, 60].map((minutes) => (
                <button
                  key={minutes}
                  onClick={() => applyLimit(minutes)}
                  aria-pressed={readingLimitSeconds === minutes * 60}
                  className={`px-2 py-1 text-xs rounded transition-colors ${
                    readingLimitSeconds === minutes * 60
                      ? 'bg-cyan-500 text-white'
                      : 'bg-gray-600 text-gray-300 hover:bg-gray-500'
                  }`}
                >
                  {minutes} dk
                </button>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-gray-400">
            Süre dolunca otomatik durur. "1 saat okuma" için 60 dk ver, kalan süre sayfada da görünür.
          </p>
        </div>
      )}

      <div className="flex items-center justify-between">
        <button
          onClick={onOpenPdfViewer}
          className="py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
          style={{ width: '48%' }}
        >
          PDF Viewer
        </button>
        <button
          onClick={onOpenReaderView}
          className="py-2 text-sm font-medium rounded-lg bg-teal-600 hover:bg-teal-500 text-white transition-colors"
          style={{ width: '48%' }}
        >
          Reader View
        </button>
      </div>
      <p className="text-[11px] text-center text-gray-400">Reader View shortcut: Ctrl+Shift+R</p>

      <div className="p-3 bg-gray-700/50 rounded-lg space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-gray-300">Smart Speed</span>
          <ToggleButton
            enabled={smartSpeedEnabled}
            onClick={onToggleSmartSpeed}
            activeClass="bg-green-500 text-white"
          />
        </div>
        <p className="text-[11px] text-gray-400">
          Adjusts speed based on text density
        </p>
      </div>
    </div>
  );
};

export default ReaderTab;
