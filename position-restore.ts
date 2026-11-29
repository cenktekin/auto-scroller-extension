import { handleChromeError } from './errors';

export interface RestoredPosition {
  scrollTop: number;
  progress: number;
  readingMode: boolean;
}

/**
 * Restores a saved reading position. Lazy-loaded pages grow after first paint, so
 * the target is only trustworthy once `scrollHeight` stops changing.
 */
export class PositionRestorer {
  private static readonly STABLE_INTERVAL_MS = 200;
  private static readonly MAX_WAIT_MS = 3000;
  private static readonly STABLE_PASSES = 2;

  constructor(private readonly targetFor: (progress: number) => number) {}

  /** Resolves with the px offset it scrolled to, or null when it did not touch the page. */
  async restore(saved: RestoredPosition): Promise<number | null> {
    if (this.readerAlreadyMoved()) return null;

    const stable = await this.waitForStableHeight();
    if (!stable || this.readerAlreadyMoved()) return null;

    const top = this.targetFor(saved.progress);
    if (top <= 0) return null;

    try {
      const scroller = document.scrollingElement || document.documentElement;
      scroller.scrollTop = top;
      return Math.round(scroller.scrollTop);
    } catch (error) {
      handleChromeError('restoring reading position', error);
      return null;
    }
  }

  private readerAlreadyMoved(): boolean {
    const scroller = document.scrollingElement || document.documentElement;
    return (scroller.scrollTop || 0) > 50;
  }

  private async waitForStableHeight(): Promise<boolean> {
    const scroller = () => document.scrollingElement || document.documentElement;
    const startedAt = Date.now();
    let last = scroller().scrollHeight;
    let stablePasses = 0;

    while (Date.now() - startedAt < PositionRestorer.MAX_WAIT_MS) {
      await new Promise((resolve) => setTimeout(resolve, PositionRestorer.STABLE_INTERVAL_MS));
      const height = scroller().scrollHeight;
      if (height === last && height > window.innerHeight) {
        stablePasses += 1;
        if (stablePasses >= PositionRestorer.STABLE_PASSES) return true;
      } else {
        stablePasses = 0;
        last = height;
      }
    }

    return stablePasses > 0;
  }
}
