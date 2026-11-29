import type { ReaderSettings } from './types';
import { formatClock, formatSpeed } from './utils';

const FOCUS_LINE_ID = 'autoscroll-focus-line';
const PROGRESS_BAR_ID = 'autoscroll-progress';
const SPEED_TOAST_ID = 'autoscroll-speed-toast';
const RESUME_MARKER_ID = 'autoscroll-resume-marker';
const RESUME_TOAST_ID = 'autoscroll-resume-toast';
const TIMER_CHIP_ID = 'autoscroll-timer-chip';

/** Owns the two injected page overlays: the focus line and the progress bar. */
export class ScrollOverlay {
  private focusLine: HTMLElement | null = null;
  private progressBar: HTMLElement | null = null;

  createFocusLine(settings: ReaderSettings): HTMLElement | null {
    if (this.focusLine) {
      this.focusLine.remove();
    }
    this.focusLine = document.createElement('div');
    this.focusLine.id = FOCUS_LINE_ID;
    if (document.body) {
      document.body.appendChild(this.focusLine);
      this.applyFocusLineStyle(settings);
      return this.focusLine;
    }
    return null;
  }

  createProgressBar(settings: ReaderSettings): void {
    if (this.progressBar) this.progressBar.remove();
    this.progressBar = document.createElement('div');
    this.progressBar.id = PROGRESS_BAR_ID;
    Object.assign(this.progressBar.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      height: '3px',
      width: '0%',
      background: `linear-gradient(90deg, ${settings.lineColor}, ${settings.lineColor}aa)`,
      zIndex: '2147483646',
      pointerEvents: 'none',
      transition: 'width 0.1s linear',
      opacity: settings.isScrolling ? '1' : '0',
    });
    document.body?.appendChild(this.progressBar);
  }

  /** Small on-page timer pill: elapsed reading time, and the countdown limit when one is set. */
  createTimerChip(): void {
    document.getElementById(TIMER_CHIP_ID)?.remove();
    const chip = document.createElement('div');
    chip.id = TIMER_CHIP_ID;
    Object.assign(chip.style, {
      position: 'fixed',
      top: '12px',
      right: '12px',
      padding: '4px 10px',
      borderRadius: '999px',
      background: 'rgba(17, 24, 39, 0.85)',
      color: '#e5e7eb',
      fontSize: '12px',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      zIndex: '2147483646',
      pointerEvents: 'none',
      opacity: '0',
      transition: 'opacity 0.2s',
    });
    document.body?.appendChild(chip);
  }

  /** Shows the elapsed time; with a limit the countdown target is appended. */
  updateTimer(elapsedSeconds: number, limitSeconds: number): void {
    const chip = document.getElementById(TIMER_CHIP_ID);
    if (!chip) return;
    chip.textContent = '⏱ ' + (limitSeconds > 0
      ? `${formatClock(elapsedSeconds)} / ${formatClock(limitSeconds)}`
      : formatClock(elapsedSeconds));
    chip.style.opacity = '1';
  }

  hideTimer(): void {
    const chip = document.getElementById(TIMER_CHIP_ID);
    if (chip) chip.style.opacity = '0';
  }

  /** Toast shown when a reading-time limit runs out; visible until clicked. */
  showLimitToast(): void {
    document.getElementById(RESUME_TOAST_ID)?.remove();
    document.getElementById(SPEED_TOAST_ID)?.remove();
    const toast = document.createElement('div');
    toast.id = SPEED_TOAST_ID;
    toast.textContent = '⏱ Okuma süresi doldu — otomatik durduruldu';
    Object.assign(toast.style, {
      position: 'fixed',
      bottom: '24px',
      left: '50%',
      transform: 'translateX(-50%)',
      background: 'rgba(17, 24, 39, 0.94)',
      color: '#e5e7eb',
      padding: '8px 16px',
      borderRadius: '8px',
      fontSize: '13px',
      fontFamily: 'system-ui, sans-serif',
      zIndex: '2147483647',
      pointerEvents: 'none',
      transition: 'opacity 0.3s',
      opacity: '1',
    });
    document.body?.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  updateProgress(isScrolling: boolean): void {
    if (!this.progressBar) return;
    const scroller = document.scrollingElement || document.documentElement;
    const maxScroll = Math.max(1, scroller.scrollHeight - window.innerHeight);
    const pct = Math.min(100, (scroller.scrollTop / maxScroll) * 100);
    this.progressBar.style.width = `${pct}%`;
    this.progressBar.style.opacity = isScrolling ? '1' : '0';
  }

  /** Marks the saved reading position on the progress bar, visible before scrolling starts. */
  showResumeMarker(progress: number): void {
    document.getElementById(RESUME_MARKER_ID)?.remove();
    const pct = Math.min(100, Math.max(0, progress * 100));
    if (pct <= 0) return;
    const marker = document.createElement('div');
    marker.id = RESUME_MARKER_ID;
    Object.assign(marker.style, {
      position: 'fixed',
      top: '0',
      left: `${pct}%`,
      width: '2px',
      height: '48px',
      background: '#39ff14',
      boxShadow: '0 0 6px #39ff14',
      zIndex: '2147483646',
      pointerEvents: 'none',
      transition: 'opacity 0.2s',
      opacity: '1',
    });
    document.body?.appendChild(marker);
  }

  hideResumeMarker(): void {
    document.getElementById(RESUME_MARKER_ID)?.remove();
  }

  /** Toast that resumes a saved position; clickable, unlike the speed toast. */
  showResumeToast(progress: number, onRestart: () => void): void {
    document.getElementById(RESUME_TOAST_ID)?.remove();
    const toast = document.createElement('div');
    toast.id = RESUME_TOAST_ID;
    Object.assign(toast.style, {
      position: 'fixed',
      bottom: '24px',
      left: '50%',
      transform: 'translateX(-50%)',
      background: 'rgba(17, 24, 39, 0.94)',
      color: '#e5e7eb',
      padding: '8px 14px',
      borderRadius: '8px',
      fontSize: '13px',
      fontFamily: 'system-ui, sans-serif',
      zIndex: '2147483647',
      pointerEvents: 'auto',
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      boxShadow: '0 6px 18px rgba(0,0,0,0.4)',
    });

    const label = document.createElement('span');
    label.textContent = `Kaldığın yerden devam: %${Math.round(progress * 100)}`;

    const restart = document.createElement('button');
    restart.textContent = 'Başa dön';
    Object.assign(restart.style, {
      background: 'transparent',
      border: '1px solid #4b5563',
      color: '#39ff14',
      borderRadius: '6px',
      padding: '2px 8px',
      fontSize: '12px',
      cursor: 'pointer',
      fontFamily: 'inherit',
    });
    restart.addEventListener('click', () => {
      toast.remove();
      onRestart();
    });

    toast.append(label, restart);
    document.body?.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 300);
    }, 2500);
  }

  applyFocusLineStyle(settings: ReaderSettings): void {
    if (!this.focusLine) return;
    const color = settings.lineColor;
    const opacity = settings.lineOpacity / 100;

    Object.assign(this.focusLine.style, {
      position: 'fixed',
      top: `${settings.focusLinePosition}%`,
      left: '0',
      width: '100%',
      height: `${settings.lineThickness}px`,
      backgroundColor: color,
      boxShadow: `0 0 5px ${color}, 0 0 10px ${color}, 0 0 15px ${color}`,
      opacity: opacity.toString(),
      zIndex: '2147483647',
      pointerEvents: 'none',
      transition: 'opacity 0.2s',
      visibility: settings.isScrolling ? 'visible' : 'hidden',
    });
  }

  setVisibility(visible: boolean): void {
    if (this.focusLine) this.focusLine.style.visibility = visible ? 'visible' : 'hidden';
    if (this.progressBar) this.progressBar.style.opacity = visible ? '1' : '0';
  }

  showSpeedToast(speed: number): void {
    const existing = document.getElementById(SPEED_TOAST_ID);
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.id = SPEED_TOAST_ID;
    toast.textContent = `Speed: ${formatSpeed(speed)}`;
    Object.assign(toast.style, {
      position: 'fixed',
      bottom: '24px',
      left: '50%',
      transform: 'translateX(-50%)',
      background: 'rgba(17, 24, 39, 0.9)',
      color: '#e5e7eb',
      padding: '6px 16px',
      borderRadius: '8px',
      fontSize: '13px',
      fontFamily: 'system-ui, sans-serif',
      zIndex: '2147483647',
      pointerEvents: 'none',
      transition: 'opacity 0.3s',
      opacity: '1',
    });
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 300);
    }, 800);
  }
}
