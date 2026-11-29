import type { ChromeMessage } from './types';
import { SettingsStore } from './settings-store';
import { ScrollOverlay } from './overlay';
import { TextDensityAnalyzer } from './density-analyzer';
import { ReadingStatsTracker } from './reading-stats';
import { ScrollController } from './scroll-controller';
import { PositionStore } from './position-store';
import { PositionRestorer } from './position-restore';
import { extractArticle } from './article-extractor';
import { ERROR_MESSAGES, handleChromeError, showUserError } from './errors';

(() => {
  const store = new SettingsStore();
  const overlay = new ScrollOverlay();
  const density = new TextDensityAnalyzer();
  const stats = new ReadingStatsTracker(store.storageAvailable);
  const positions = new PositionStore();
  const restorer = new PositionRestorer((progress) => positions.targetFor(progress));
  const scroller = new ScrollController(store, overlay, density, stats, positions);

  const handleMessage = (message: ChromeMessage): unknown => {
    switch (message.type) {
      case 'TOGGLE_SCROLL':
        scroller.toggle();
        return { isScrolling: store.current.isScrolling };
      case 'UPDATE_SETTINGS':
        if (message.payload) {
          scroller.updateSettings(message.payload);
        }
        return { success: true };
      case 'GET_STATUS':
        return { isScrolling: store.current.isScrolling };
      case 'EXTRACT_ARTICLE': {
        const article = extractArticle();
        if (!article) return { success: false, error: 'article-not-found' };
        return { success: true, article };
      }
      case 'TOGGLE_SMART_SPEED': {
        const next = !store.current.smartSpeedEnabled;
        scroller.updateSettings({ smartSpeedEnabled: next });
        if (store.storageAvailable) {
          store.persist({ smartSpeedEnabled: next });
        }
        return { smartSpeedEnabled: next };
      }
      case 'SET_READING_LIMIT': {
        const minutes = Number(message.payload?.minutes ?? 0);
        scroller.setReadingLimit(minutes);
        return { readingLimitSeconds: scroller.getReadingLimit };
      }
      case 'GET_READING_STATS':
        return {
          ...stats.getTodayStats(),
          sessionDuration: stats.getSessionDuration(),
          smartSpeedEnabled: !!store.current.smartSpeedEnabled,
          recentDays: stats.getRecentDays(7),
          readingLimitSeconds: scroller.getReadingLimit,
          isScrolling: store.current.isScrolling,
        };
      default:
        console.warn('AutoScroll Reader: Unknown message type received:', message.type);
        return { error: 'Unknown message type' };
    }
  };

  const setupMessageListener = (): void => {
    try {
      chrome.runtime.onMessage.addListener((message: ChromeMessage, _sender, sendResponse) => {
        try {
          sendResponse(handleMessage(message));
        } catch (error) {
          handleChromeError('message processing', error);
          showUserError(ERROR_MESSAGES.MESSAGE_HANDLING_FAILED);
          sendResponse({ error: 'Message processing failed' });
        }
        return true; // Indicates that the response is sent asynchronously
      });
    } catch (error) {
      handleChromeError('setting up message listener', error);
      showUserError(ERROR_MESSAGES.MESSAGE_HANDLING_FAILED);
    }
  };

  const resumeFromSavedPosition = async (): Promise<void> => {
    if (!positions.tracked) return;
    const saved = await positions.load();
    if (!saved) return;

    overlay.showResumeMarker(saved.progress);
    const landed = await restorer.restore(saved);
    if (landed === null) return;

    overlay.hideResumeMarker();
    overlay.showResumeToast(saved.progress, () => {
      const scrollerEl = document.scrollingElement || document.documentElement;
      scrollerEl.scrollTop = 0;
      void positions.saveNow();
    });
  };

  const init = async (): Promise<void> => {
    await store.load();

    if (!overlay.createFocusLine(store.current)) {
      handleChromeError('creating focus line', 'document.body not available');
      showUserError(ERROR_MESSAGES.DOM_MANIPULATION_FAILED);
    }
    overlay.createProgressBar(store.current);
    overlay.createTimerChip();

    setupMessageListener();
    store.watch(() => scroller.isToggling, (next) => {
      overlay.applyFocusLineStyle(next);
      overlay.setVisibility(next.isScrolling);
    });
    scroller.setupSpeedHotkeys();
    scroller.setupUserScrollPause();

    await stats.load();

    await resumeFromSavedPosition();
    scroller.setupPositionTracking();
    positions.watchExit();

    if (store.current.autoStartOnLoad) {
      scroller.autoStart();
    }
  };

  // Ensure the script is only injected and run once
  if (!(window as any).autoScrollReaderInjected) {
    (window as any).autoScrollReaderInjected = true;
    void init();
  }
})();
