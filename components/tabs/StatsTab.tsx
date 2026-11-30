import React from 'react';
import type { ReaderSettings, ReadingStatsResponse } from '../../types';
import { ToggleButton } from '../ToggleButton';
import { RecentReading } from '../RecentReading';

interface StatsTabProps {
  settings: ReaderSettings;
  onChange: (update: Partial<ReaderSettings>) => void;
  currentHost: string | null;
  perSiteEnabled: boolean;
  hasSiteOverride: boolean;
  onTogglePerSite: () => void;
  onResetSite: () => void;
  readingStats: ReadingStatsResponse;
}

const StatsTab: React.FC<StatsTabProps> = ({
  settings,
  onChange,
  currentHost,
  perSiteEnabled,
  hasSiteOverride,
  onTogglePerSite,
  onResetSite,
  readingStats,
}) => {
  const showToday = readingStats.totalSeconds > 0 || readingStats.sessionDuration > 0;
  const hasHistory = (readingStats.recentDays ?? []).some(
    (day) => day.stats.totalSeconds > 0 || day.stats.totalWords > 0,
  );

  return (
    <div className="tab-panel space-y-3">
      <section className="p-3 bg-gray-700/50 rounded-lg space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-medium text-gray-300">Site settings</div>
            <div className="text-[11px] text-gray-400">{currentHost ?? 'No site'}</div>
          </div>
          <div className="flex items-center gap-1">
            {perSiteEnabled && hasSiteOverride && (
              <button
                onClick={onResetSite}
                className="px-2 py-1 text-xs font-medium rounded bg-gray-600 text-gray-300 hover:bg-gray-500 transition-colors"
              >
                Reset
              </button>
            )}
            <ToggleButton
              enabled={perSiteEnabled}
              onClick={onTogglePerSite}
              disabled={!currentHost}
              title={currentHost ? 'Apply settings to this site only' : 'No injectable site'}
            />
          </div>
        </div>
        <p className="text-[11px] text-gray-400">
          When ON, changes apply only to this site.
        </p>
      </section>

      {showToday && (
        <div className="p-3 bg-gray-700/50 rounded-lg space-y-2">
          <h3 className="text-sm font-medium text-gray-300">Today's Reading</h3>
          <div className="grid grid-cols-4 gap-1 text-xs">
            <div className="text-center p-1 bg-gray-600/50 rounded">
              <div className="text-cyan-400 font-bold">
                {Math.floor(readingStats.totalSeconds / 60)}m
              </div>
              <div className="text-gray-400">Total</div>
            </div>
            <div className="text-center p-1 bg-gray-600/50 rounded">
              <div className="text-cyan-400 font-bold">
                {readingStats.totalWords.toLocaleString()}
              </div>
              <div className="text-gray-400">Words</div>
            </div>
            <div className="text-center p-1 bg-gray-600/50 rounded">
              <div className="text-cyan-400 font-bold">
                {readingStats.sessions}
              </div>
              <div className="text-gray-400">Sessions</div>
            </div>
            <div className="text-center p-1 bg-gray-600/50 rounded">
              <div className="text-cyan-400 font-bold">
                {Math.floor(readingStats.sessionDuration / 60)}m
              </div>
              <div className="text-gray-400">Current</div>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-gray-300">Auto-start on load</span>
        <ToggleButton
          enabled={!!settings.autoStartOnLoad}
          onClick={() => onChange({ autoStartOnLoad: !settings.autoStartOnLoad })}
          activeClass="bg-green-500 text-white"
        />
      </div>

      {hasHistory && (
        <details>
          <summary className="text-sm font-medium text-gray-300 cursor-pointer p-1">Last 7 days</summary>
          <div className="pt-2">
            <RecentReading days={readingStats.recentDays ?? []} />
          </div>
        </details>
      )}

      <div className="flex items-center justify-between">
        <a
          href="https://github.com/cenktekin"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center rounded-lg ring-1 ring-gray-600 ring-offset-2 ring-offset-gray-800 text-gray-100 hover:text-white transition-all"
          style={{ width: '20%', height: '40px' }}
          title="GitHub Repository"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path fillRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.016c0 4.427 2.865 8.184 6.839 9.504.5.092.682-.217.682-.483 0-.237-.009-.866-.014-1.699-2.782.604-3.369-1.342-3.369-1.342-.454-1.154-1.11-1.462-1.11-1.462-.907-.62.069-.607.069-.607 1.003.071 1.53 1.03 1.53 1.03.892 1.53 2.341 1.088 2.91.833.091-.647.35-1.088.636-1.339-2.221-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.989 1.029-2.689-.103-.253-.446-1.272.098-2.65 0 0 .84-.269 2.75 1.027A9.564 9.564 0 0 1 12 6.844c.85.004 1.705.115 2.505.337 1.908-1.296 2.747-1.027 2.747-1.027.546 1.378.203 2.397.1 2.65.641.7 1.028 1.596 1.028 2.689 0 3.848-2.338 4.695-4.566 4.944.359.31.678.921.678 1.856 0 1.339-.012 2.419-.012 2.749 0 .268.18.58.688.481A10.022 10.022 0 0 0 22 12.016C22 6.484 17.523 2 12 2Z" clipRule="evenodd"/>
          </svg>
        </a>
        <a
          href="https://buymeacoffee.com/cenktekin"
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 ml-2 py-2 text-sm font-semibold rounded-lg transition-all no-underline"
          style={{
            background: '#F59E0B',
            color: '#111827',
            textDecoration: 'none',
            boxShadow: '0 6px 14px rgba(245, 158, 11, 0.35)'
          }}
        >
          Buy me a coffee ☕
        </a>
      </div>
    </div>
  );
};

export default StatsTab;
