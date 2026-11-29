import type { PositionMap } from './types';
import { POSITIONS_KEY } from './types';
import { normalizeUrl, progressFor, scrollTopFor, shouldRestore, trimPositions } from './positions';
import { handleChromeError } from './errors';

/**
 * Persists where the reader stopped, so a long article can be resumed in a later
 * session. Positions live in `chrome.storage.local`: they never leave the device.
 */
export class PositionStore {
  private static readonly SAVE_DEBOUNCE_MS = 1500;

  private readonly storageAvailable: boolean;
  private readonly urlKey: string | null;
  private debounceId: number | null = null;
  private pending: boolean = false;

  constructor() {
    this.storageAvailable = !!(typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local);
    this.urlKey = normalizeUrl(window.location.href);
  }

  get tracked(): boolean {
    return this.urlKey !== null;
  }

  private async readAll(): Promise<PositionMap> {
    if (!this.storageAvailable) return {};
    try {
      const result = await chrome.storage.local.get(POSITIONS_KEY);
      return (result[POSITIONS_KEY] as PositionMap) ?? {};
    } catch (error) {
      handleChromeError('reading saved positions', error);
      return {};
    }
  }

  /** The saved position for this page, or undefined when there is nothing worth resuming. */
  async load(): Promise<{ scrollTop: number; progress: number; readingMode: boolean } | undefined> {
    if (!this.urlKey) return undefined;
    const map = await this.readAll();
    const saved = map[this.urlKey];
    if (!saved || !shouldRestore(saved, 0)) return undefined;
    return { scrollTop: saved.scrollTop, progress: saved.progress, readingMode: !!saved.readingMode };
  }

  /** Scroll target for a saved progress on the current layout. */
  targetFor(progress: number): number {
    const scroller = document.scrollingElement || document.documentElement;
    return scrollTopFor(progress, scroller.scrollHeight, window.innerHeight);
  }

  /** Debounced save, for the scroll loop — never writes on every frame. */
  saveSoon(): void {
    if (!this.urlKey) return;
    this.pending = true;
    if (this.debounceId !== null) return;
    this.debounceId = window.setTimeout(() => {
      this.debounceId = null;
      void this.saveNow();
    }, PositionStore.SAVE_DEBOUNCE_MS);
  }

  /** Immediate save: used when the tab is hidden, unloaded, or the reader jumps to the top. */
  async saveNow(): Promise<void> {
    if (!this.urlKey) return;
    this.pending = false;
    if (this.debounceId !== null) {
      clearTimeout(this.debounceId);
      this.debounceId = null;
    }
    const scroller = document.scrollingElement || document.documentElement;
    const scrollTop = Math.round(scroller.scrollTop);
    const progress = progressFor(scrollTop, scroller.scrollHeight, window.innerHeight);

    try {
      const map = await this.readAll();
      map[this.urlKey] = {
        urlKey: this.urlKey,
        scrollTop,
        progress,
        scrollHeight: scroller.scrollHeight,
        title: document.title.slice(0, 120),
        readingMode: false,
        updatedAt: Date.now(),
      };
      await chrome.storage.local.set({ [POSITIONS_KEY]: trimPositions(map) });
    } catch (error) {
      handleChromeError('saving reading position', error);
    }
  }

  /** Saves on tab hide / page unload; `pagehide` cannot await, so this is fire-and-forget. */
  watchExit(): void {
    if (!this.urlKey) return;
    const flush = () => {
      if (!this.pending) return;
      void this.saveNow();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
    window.addEventListener('pagehide', flush);
  }
}
