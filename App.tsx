
import React, { useState, useEffect, useCallback } from 'react';
import type { ReaderSettings, ChromeMessage, ReadingStatsResponse } from './types';
import { useReaderSettings } from './hooks/useChromeStorage';
import { useSiteSettings } from './hooks/useSiteSettings';
import TabBar from './components/TabBar';
import type { TabDefinition } from './components/TabBar';
import ScrollTab from './components/tabs/ScrollTab';
import LineTab from './components/tabs/LineTab';
import ReaderTab from './components/tabs/ReaderTab';
import StatsTab from './components/tabs/StatsTab';
import { isInjectableUrl, hostFromUrl, clampReadingLimit } from './utils';
import { extractAndOpenReader } from './reader-launcher';

const TABS: TabDefinition[] = [
  { id: 'scroll', label: 'Scroll' },
  { id: 'line', label: 'Line' },
  { id: 'reader', label: 'Reader' },
  { id: 'stats', label: 'Stats' },
];

const App: React.FC = () => {
  const [settings, updateSettings] = useReaderSettings();
  const { siteSettings, setOverride, clearOverride, isPerSite, setPerSite } = useSiteSettings();
  const [currentHost, setCurrentHost] = useState<string | null>(null);
  const [isContentScriptActive, setIsContentScriptActive] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const [smartSpeedEnabled, setSmartSpeedEnabled] = useState(false);
  const [activeTab, setActiveTab] = useState<string>(TABS[0].id);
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

  const handleToggleSmartSpeed = () => {
    sendMessageToContentScript({ type: 'TOGGLE_SMART_SPEED' });
    setSmartSpeedEnabled((prev) => !prev);
  };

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
    <div className="popup-shell">
      <header className="popup-header">
        <h1 className="text-xl font-bold tracking-wider">AutoScroll Reader</h1>
        <div className={`w-3 h-3 rounded-full ${isContentScriptActive ? 'bg-green-400 animate-pulse' : 'bg-red-500'}`} title={isContentScriptActive ? 'Active' : 'Inactive'}></div>
      </header>

      <TabBar tabs={TABS} activeTab={activeTab} onChange={setActiveTab} />

      <div
        className="popup-scroll"
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
      >
        {activeTab === 'scroll' && (
          <ScrollTab settings={activeSettings} onChange={handleSettingChange} />
        )}
        {activeTab === 'line' && (
          <LineTab settings={activeSettings} onChange={handleSettingChange} />
        )}
        {activeTab === 'reader' && (
          <ReaderTab
            isContentScriptActive={isContentScriptActive}
            smartSpeedEnabled={smartSpeedEnabled}
            onToggleSmartSpeed={handleToggleSmartSpeed}
            readingStats={readingStats}
            onApplyReadingLimit={applyReadingLimit}
            onOpenPdfViewer={handleOpenPdfViewer}
            onOpenReaderView={handleOpenReaderView}
          />
        )}
        {activeTab === 'stats' && (
          <StatsTab
            settings={activeSettings}
            onChange={handleSettingChange}
            currentHost={currentHost}
            perSiteEnabled={perSiteEnabled}
            hasSiteOverride={hasSiteOverride}
            onTogglePerSite={handleTogglePerSite}
            onResetSite={handleResetSite}
            readingStats={readingStats}
          />
        )}
      </div>

      <div className="popup-footer">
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
      </div>
    </div>
  );
};

export default App;
