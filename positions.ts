import type { PositionMap } from './types';
import { MAX_STORED_POSITIONS, RESTORE_SKIP_THRESHOLD } from './types.ts';

/** Progress (0..1) of a scroll position, safe against an unscrollable page. */
export function progressFor(scrollTop: number, scrollHeight: number, viewportHeight: number): number {
  const scrollable = scrollHeight - viewportHeight;
  if (!Number.isFinite(scrollable) || scrollable <= 0) return 0;
  const raw = (scrollTop || 0) / scrollable;
  return Math.min(1, Math.max(0, Number.isFinite(raw) ? raw : 0));
}

/** Scroll offset in px for a stored progress on the current layout. */
export function scrollTopFor(progress: number, scrollHeight: number, viewportHeight: number): number {
  const scrollable = Math.max(0, scrollHeight - viewportHeight);
  const bounded = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  return Math.round(bounded * scrollable);
}

/** origin + pathname only: tokens, UTM codes and anchors must never reach storage. */
export function normalizeUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return `${u.origin}${u.pathname}`;
  } catch {
    return null;
  }
}

/** Keeps a stored position only when it is worth resuming. */
export function shouldRestore(position: { progress: number } | undefined, currentScrollTop: number): boolean {
  if (!position) return false;
  if (currentScrollTop > RESTORE_SKIP_THRESHOLD) return false;
  return position.progress > 0.01;
}

/** Drops the oldest entries so the stored map never grows without bound. */
export function trimPositions(map: PositionMap, limit: number = MAX_STORED_POSITIONS): PositionMap {
  const keys = Object.keys(map);
  if (keys.length <= limit) return map;
  const kept = keys
    .sort((a, b) => map[b].updatedAt - map[a].updatedAt)
    .slice(0, limit);
  const next: PositionMap = {};
  for (const key of kept) next[key] = map[key];
  return next;
}
