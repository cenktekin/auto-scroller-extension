import type { ReaderSettings, PerSiteSettings } from './types';
import { DEFAULT_SETTINGS, SPEECH_RATE_DEFAULT, SPEECH_RATE_MAX, SPEECH_RATE_MIN, SPEED_DECIMALS, SPEED_MAX, SPEED_MIN } from './types.ts';

export function isInjectableUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    const proto = u.protocol;
    const host = u.host;
    if (proto === 'chrome:' || proto === 'edge:' || proto === 'opera:' || proto === 'about:') return false;
    if (proto === 'chrome-extension:') return false;
    if (host.endsWith('chrome.google.com') || host.endsWith('chromewebstore.google.com')) return false;
    return proto === 'http:' || proto === 'https:';
  } catch {
    return false;
  }
}

/** Returns the hostname of an http(s) URL, or null for unsupported schemes. */
export function hostFromUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname || null;
  } catch {
    return null;
  }
}

/** Merges global settings with a per-site override (override wins). Always returns a new object. */
export function resolveSettings(base: ReaderSettings, override?: PerSiteSettings): ReaderSettings {
  const merged = { ...base, ...(override ?? {}) };
  return { ...merged, scrollSpeed: clampSpeed(merged.scrollSpeed) };
}

/** Clamps a scroll speed to the allowed range and snaps it to SPEED_DECIMALS places. */
export function clampSpeed(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SETTINGS.scrollSpeed;
  const factor = 10 ** SPEED_DECIMALS;
  const bounded = Math.min(SPEED_MAX, Math.max(SPEED_MIN, value));
  return Math.round(bounded * factor) / factor;
}

/** Renders a scroll speed for the UI, e.g. `5` stays `5`, `5.1` stays `5.1`. */
export function formatSpeed(value: number): string {
  return String(clampSpeed(value));
}

/** Speech rate is independent of scroll speed and has its own bounds. */
export function clampSpeechRate(value: number): number {
  if (!Number.isFinite(value)) return SPEECH_RATE_DEFAULT;
  const bounded = Math.min(SPEECH_RATE_MAX, Math.max(SPEECH_RATE_MIN, value));
  return Math.round(bounded * 100) / 100;
}

export function formatSpeechRate(value: number): string {
  const rate = clampSpeechRate(value);
  // 1 -> "1", 1.5 -> "1.5", 1.05 -> "1.05"
  return String(Number(rate.toFixed(2)));
}
