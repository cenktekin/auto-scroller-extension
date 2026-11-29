
import React, { useState, useEffect, useCallback } from 'react';
import type { ReaderSettings, ChromeMessage, ReadingStatsResponse } from './types';
import { useReaderSettings } from './hooks/useChromeStorage';
import { useSiteSettings } from './hooks/useSiteSettings';
import { Slider } from './components/Slider';
import { ColorButton } from './components/ColorButton';
import { ToggleButton } from './components/ToggleButton';
import { RecentReading } from './components/RecentReading';
import { isInjectableUrl, hostFromUrl, clampSpeed, formatClock, clampReadingLimit } from './utils';
import { SPEED_MAX, SPEED_MIN, SPEED_STEP } from './types';
import { extractAndOpenReader } from './reader-launcher';

const NEON_COLORS = ['#00ffff', '#39ff14', '#ff00ff', '#ff3366', '#fdda0d'];

const App: React.FC = () => {
  const [settings, updateSettings] = useReaderSettings();
  const { siteSettings, setOverride, clearOverride, isPerSite, setPerSite } = useSiteSettings();
  const [currentHost, setCurrentHost] = useState<string | null>(null);
  const [isContentScriptActive, setIsContentScriptActive] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const [smartSpeedEnabled, setSmartSpeedEnabled] = useState(false);
  const [limitInput, setLimitInput] = useState('');
  const [readingStats, setReadingStats] = useState<ReadingStatsResponse>({
    totalSeconds: 0,
    totalWords: 0,
    sessions: 0,
    sessionDuration: 0,
    smartSpeedEnabled: false,
    recentDays: []
  });

  const isChromeApiAvailable = typeof chrome !== 'undefined' && chrome.tabs && chrome.scripting && chrome.runtime;

  const sendMessageToContentScript = useCallback((message: ChromeMessage) => {
    if (!isChromeApiAvailable) {
      return;
    }

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0] && tabs[0].id) {
        const tabId = tabs[0].id;
        const tabUrl = (tabs[0] as any).url as string | undefined;
        if (!isInjectableUrl(tabUrl)) {
          setIsContentScriptActive(false);
          return;
        }
        chrome.scripting.executeScript({
          target: { tabId },
          files: ['content.js']
        }).then(() => {
          chrome.tabs.sendMessage(tabId, message, (response) => {
            if (!chrome.runtime.lastError && response) {
              if (response.isScrolling !== undefined) {
                  setIsScrolling(response.isScrolling);
              }
              setIsContentScriptActive(true);
            }
          });
        }).catch((err) => {
          console.warn('AutoScroll Reader: could not inject content script:', err);
          setIsContentScriptActive(false);
        });
      }
    });
  }, [isChromeApiAvailable]);
  
  useEffect(() => {
    if (!isChromeApiAvailable) {
        return;
    }

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0] && tabs[0].id) {
        const tabId = tabs[0].id;
        const tabUrl = (tabs[0] as any).url as string | undefined;
        setCurrentHost(hostFromUrl(tabUrl));
        if (!isInjectableUrl(tabUrl)) {
          setIsContentScriptActive(false);
          return;
        }
        chrome.scripting.executeScript({
          target: { tabId },
          files: ['content.js']
        }).then(() => {
          chrome.tabs.sendMessage(tabId, { type: 'GET_STATUS' }, (response) => {
            if (!chrome.runtime.lastError && response) {
              setIsScrolling(response.isScrolling);
              setIsContentScriptActive(true);
            } else {
               setIsContentScriptActive(false);
            }
          });
          chrome.tabs.sendMessage(tabId, { type: 'GET_READING_STATS' }, (response) => {
            if (!chrome.runtime.lastError && response) {
              setReadingStats(response);
              setSmartSpeedEnabled(response.smartSpeedEnabled ?? false);
            }
          });
        }).catch((err) => {
          console.warn('AutoScroll Reader: could not inject content script:', err);
          setIsContentScriptActive(false);
        });
      }
    });
  }, [isChromeApiAvailable]);


  const handleToggleScrolling = () => {
    sendMessageToContentScript({ type: 'TOGGLE_SCROLL' });
  };

  const readingLimitSeconds = readingStats.readingLimitSeconds ?? 0;

  /** Live timer: while the popup is open and scrolling, refresh stats every second. */
  useEffect(() => {
    if (!isChromeApiAvailable || !isContentScriptActive) return;
    const poll = () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tabId = tabs[0]?.id;
        if (!tabId) return;
        chrome.tabs.sendMessage(tabId, { type: 'GET_READING_STATS' }, (response) => {
          if (chrome.runtime.lastError || !response) return;
          setReadingStats(response);
          if (response.isScrolling !== undefined) setIsScrolling(response.isScrolling);
        });
      });
    };
    poll();
    const interval = window.setInterval(poll, 1000);
    return () => window.clearInterval(interval);
  }, [isChromeApiAvailable, isContentScriptActive, isScrolling]);

  /** Applies a reading-time limit (minutes) on the active page; 0 clears it. */
  const applyReadingLimit = (minutes: number) => {
    const clamped = clampReadingLimit(minutes);
    setReadingStats((prev) => ({ ...prev, readingLimitSeconds: clamped * 60 }));
    sendMessageToContentScript({ type: 'SET_READING_LIMIT', payload: { minutes: clamped } });
    setLimitInput('');
  };

  const handleOpenPdfViewer = () => {
    try {
      if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.tabs) {
        console.warn('Chrome APIs not available to open PDF viewer.');
        return;
      }
      const url = chrome.runtime.getURL('pdf-viewer.html');
      chrome.tabs.create({ url });
    } catch (err) {
      console.error('Failed to open PDF viewer:', err);
    }
  };

  const handleOpenReaderView = () => {
    if (!isChromeApiAvailable) {
      console.warn('Chrome APIs not available to open reader view.');
      return;
    }
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (!tab?.id) return;
      extractAndOpenReader(tab.id, tab.url, tab.title).catch((err) => {
        console.warn('AutoScroll Reader: could not open reader view:', err);
      });
    });
  };
  
  const siteOverride = currentHost ? siteSettings[currentHost] : undefined;
  const perSiteEnabled = isPerSite(currentHost);
  const activeSettings = perSiteEnabled && siteOverride ? { ...settings, ...siteOverride } : settings;
  const hasSiteOverride = !!siteOverride;

  const handleSettingChange = (update: Partial<ReaderSettings>) => {
    if (perSiteEnabled && currentHost) {
      setOverride(currentHost, update);
    } else {
      updateSettings(update);
    }
    sendMessageToContentScript({ type: 'UPDATE_SETTINGS', payload: update });
  };

  const handleTogglePerSite = () => setPerSite(currentHost, !perSiteEnabled);

  const handleResetSite = () => {
    if (currentHost) clearOverride(currentHost);
  };

  return (
    <div className="p-4 bg-gray-800 text-gray-100 space-y-6 w-72">
      <header className="flex items-center justify-between pb-3 border-b border-gray-700">
        <h1 className="text-xl font-bold tracking-wider">AutoScroll Reader</h1>
        <div className={`w-3 h-3 rounded-full ${isContentScriptActive ? 'bg-green-400 animate-pulse' : 'bg-red-500'}`} title={isContentScriptActive ? 'Active' : 'Inactive'}></div>
      </header>
      
      <main className="space-y-4">
        <Slider
          label="Scroll Speed"
          min={SPEED_MIN}
          max={SPEED_MAX}
          step={SPEED_STEP}
          value={clampSpeed(activeSettings.scrollSpeed)}
          onChange={(e) => handleSettingChange({ scrollSpeed: clampSpeed(Number(e.target.value)) })}
        />
        
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-gray-300">Direction</span>
          <div className="flex gap-1">
            <button
              onClick={() => handleSettingChange({ scrollDirection: 'up' })}
              aria-pressed={activeSettings.scrollDirection === 'up'}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                activeSettings.scrollDirection === 'up'
                  ? 'bg-cyan-500 text-white'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
            >
              ↑ Up
            </button>
            <button
              onClick={() => handleSettingChange({ scrollDirection: 'down' })}
              aria-pressed={activeSettings.scrollDirection === 'down'}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                activeSettings.scrollDirection === 'down'
                  ? 'bg-cyan-500 text-white'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
            >
              ↓ Down
            </button>
          </div>
        </div>
        
        <div>
          <h3 className="text-sm font-medium text-gray-300 mb-2">Focus Line</h3>
          <div className="p-3 bg-gray-700/50 rounded-lg space-y-4">
            <Slider
              label="Thickness"
              min={1}
              max={50}
              value={activeSettings.lineThickness}
              onChange={(e) => handleSettingChange({ lineThickness: parseInt(e.target.value, 10) })}
              unit="px"
            />
            <Slider
              label="Opacity"
              min={0}
              max={100}
              value={activeSettings.lineOpacity}
              onChange={(e) => handleSettingChange({ lineOpacity: parseInt(e.target.value, 10) })}
              unit="%"
            />
            <Slider
              label="Position"
              min={10}
              max={90}
              value={activeSettings.focusLinePosition}
              onChange={(e) => handleSettingChange({ focusLinePosition: parseInt(e.target.value, 10) })}
              unit="%"
            />
            <div className="flex justify-around items-center pt-2">
              {NEON_COLORS.map(color => (
                <ColorButton
                  key={color}
                  color={color}
                  isSelected={activeSettings.lineColor === color}
                  onClick={() => handleSettingChange({ lineColor: color })}
                />
              ))}
            </div>
          </div>
        </div>
      </main>

      <section className="p-3 bg-gray-700/50 rounded-lg space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-medium text-gray-300">Site settings</div>
            <div className="text-[11px] text-gray-400">{currentHost ?? 'No site'}</div>
          </div>
          <div className="flex items-center gap-1">
            {perSiteEnabled && hasSiteOverride && (
              <button
                onClick={handleResetSite}
                className="px-2 py-1 text-xs font-medium rounded bg-gray-600 text-gray-300 hover:bg-gray-500 transition-colors"
              >
                Reset
              </button>
            )}
            <ToggleButton
              enabled={perSiteEnabled}
              onClick={handleTogglePerSite}
              disabled={!currentHost}
              title={currentHost ? 'Apply settings to this site only' : 'No injectable site'}
            />
          </div>
        </div>
        <p className="text-[11px] text-gray-400">
          When ON, changes apply only to this site.
        </p>
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-gray-300">Auto-start on load</span>
          <ToggleButton
            enabled={!!activeSettings.autoStartOnLoad}
            onClick={() => handleSettingChange({ autoStartOnLoad: !activeSettings.autoStartOnLoad })}
            activeClass="bg-green-500 text-white"
          />
        </div>
      </section>

      <footer className="pt-3 border-t border-gray-700 space-y-3">
        <button
          onClick={handleToggleScrolling}
          aria-pressed={isScrolling}
          className={`w-full py-3 text-lg font-semibold rounded-lg transition-colors duration-200 ${
            isScrolling
              ? 'bg-red-600 hover:bg-red-700'
              : 'bg-cyan-500 hover:bg-cyan-600'
          }`}
        >
          {isScrolling ? 'Stop Scrolling' : 'Start Scrolling'}
        </button>
        <p className="text-xs text-center text-gray-400">Shortcut: Ctrl+Shift+S</p>

        {isContentScriptActive && (
          <div className="p-3 bg-gray-700/50 rounded-lg space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-gray-300">Okuma Sayacı</h3>
              {readingLimitSeconds > 0 && (
                <button
                  onClick={() => applyReadingLimit(0)}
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
                onKeyDown={(e) => { if (e.key === 'Enter') applyReadingLimit(Number(limitInput)); }}
                className="w-16 px-2 py-1 text-xs bg-gray-600 border border-gray-500 rounded text-gray-100"
              />
              <button
                onClick={() => applyReadingLimit(Number(limitInput))}
                className="px-2 py-1 text-xs rounded bg-cyan-600 hover:bg-cyan-500 text-white transition-colors"
              >
                Süre ver
              </button>
              <div className="flex gap-1 ml-auto">
                {[15, 30, 60].map((m) => (
                  <button
                    key={m}
                    onClick={() => applyReadingLimit(m)}
                    aria-pressed={readingLimitSeconds === m * 60}
                    className={`px-2 py-1 text-xs rounded transition-colors ${
                      readingLimitSeconds === m * 60
                        ? 'bg-cyan-500 text-white'
                        : 'bg-gray-600 text-gray-300 hover:bg-gray-500'
                    }`}
                  >
                    {m} dk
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
            onClick={handleOpenPdfViewer}
            className="py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
            style={{ width: '48%' }}
          >
            PDF Viewer
          </button>
          <button
            onClick={handleOpenReaderView}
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
              onClick={() => {
                sendMessageToContentScript({ type: 'TOGGLE_SMART_SPEED' });
                setSmartSpeedEnabled(!smartSpeedEnabled);
              }}
              activeClass="bg-green-500 text-white"
            />
          </div>
          <p className="text-[11px] text-gray-400">
            Adjusts speed based on text density
          </p>
        </div>

        {(readingStats.totalSeconds > 0 || readingStats.sessionDuration > 0) && (
          <div className="p-3 bg-gray-700/50 rounded-lg space-y-2">
            <h3 className="text-sm font-medium text-gray-300">Today's Reading</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="text-center p-2 bg-gray-600/50 rounded">
                <div className="text-cyan-400 font-bold">
                  {Math.floor(readingStats.totalSeconds / 60)}m
                </div>
                <div className="text-gray-400">Total</div>
              </div>
              <div className="text-center p-2 bg-gray-600/50 rounded">
                <div className="text-cyan-400 font-bold">
                  {readingStats.totalWords.toLocaleString()}
                </div>
                <div className="text-gray-400">Words</div>
              </div>
              <div className="text-center p-2 bg-gray-600/50 rounded">
                <div className="text-cyan-400 font-bold">
                  {readingStats.sessions}
                </div>
                <div className="text-gray-400">Sessions</div>
              </div>
              <div className="text-center p-2 bg-gray-600/50 rounded">
                <div className="text-cyan-400 font-bold">
                  {Math.floor(readingStats.sessionDuration / 60)}m
                </div>
                <div className="text-gray-400">Current</div>
              </div>
            </div>
          </div>
        )}

        <RecentReading days={readingStats.recentDays ?? []} />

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
      </footer>
    </div>
  );
};

export default App;