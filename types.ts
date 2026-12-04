
export interface ReaderSettings {
  scrollSpeed: number;
  lineThickness: number;
  lineColor: string;
  lineOpacity: number;
  isScrolling: boolean;
  scrollDirection: 'down' | 'up';
  focusLinePosition: number;
  smartSpeedEnabled?: boolean;
  autoStartOnLoad?: boolean;
  /** Read-aloud pace, independent of the scroll speed. */
  speechRate?: number;
  voiceName?: string;
}

/** Scroll speed bounds and granularity — the single source for popup, content script and PDF viewer. */
export const SPEED_MIN = 0;
export const SPEED_MAX = 10;
export const SPEED_STEP = 0.1;
export const SPEED_DECIMALS = 1;

/**
 * Speech rate is its own setting: it has nothing to do with how fast the page
 * scrolls. 1 is the browser default, 1.75 is a comfortable listening pace.
 */
export const SPEECH_RATE_MIN = 0.5;
export const SPEECH_RATE_MAX = 3;
export const SPEECH_RATE_STEP = 0.05;
export const SPEECH_RATE_DEFAULT = 1;

export const DEFAULT_SETTINGS: ReaderSettings = {
  scrollSpeed: 5,
  lineThickness: 3,
  lineColor: '#00ffff',
  lineOpacity: 80,
  isScrolling: false,
  scrollDirection: 'down',
  focusLinePosition: 50,
  smartSpeedEnabled: false,
  autoStartOnLoad: false,
  speechRate: SPEECH_RATE_DEFAULT,
};

/** Settings that can be overridden per website. Runtime state (isScrolling) is excluded. */
export type PerSiteSettings = Partial<Omit<ReaderSettings, 'isScrolling'>>;

/** Map of hostname -> per-site setting overrides. */
export type SiteSettingsMap = Record<string, PerSiteSettings>;

export const SITE_SETTINGS_KEY = 'siteSettings';

/** Hostnames where per-site mode is switched on in the popup. */
export const SITE_MODE_KEY = 'siteModeHosts';

export interface ReadingStats {
  totalSeconds: number;
  totalWords: number;
  sessions: number;
}

/** One day of stored reading stats; `date` is a local YYYY-MM-DD key. */
export interface DailyStatsEntry {
  date: string;
  stats: ReadingStats;
}

/** Response payload of GET_READING_STATS. */
export interface ReadingStatsResponse extends ReadingStats {
  sessionDuration: number;
  smartSpeedEnabled: boolean;
  recentDays?: DailyStatsEntry[];
  /** Optional countdown the user set in the popup, in seconds. 0 = no limit. */
  readingLimitSeconds?: number;
  /** Live scrolling state, so the popup timer stops ticking when the page stops. */
  isScrolling?: boolean;
}

export interface ChromeMessage {
  type: 'TOGGLE_SCROLL' | 'UPDATE_SETTINGS' | 'GET_STATUS' | 'TOGGLE_SMART_SPEED' | 'GET_READING_STATS' | 'EXTRACT_ARTICLE' | 'SET_READING_LIMIT';
  payload?: Partial<ReaderSettings> & { minutes?: number };
}

/** One saved reading position for a page, so a long article can be resumed the next day. */
export interface PagePosition {
  /** origin + pathname; query and hash are dropped so no token or tracking id is stored. */
  urlKey: string;
  scrollTop: number;
  /** scrollTop / (scrollHeight - viewportHeight), kept in 0..1 so layout shifts still land close. */
  progress: number;
  scrollHeight: number;
  title: string;
  readingMode: boolean;
  updatedAt: number;
}

export type PositionMap = Record<string, PagePosition>;

export const POSITIONS_KEY = 'autoscroll_positions';

/** Beyond this the oldest entries are dropped (LRU by updatedAt). */
export const MAX_STORED_POSITIONS = 100;

/** Restore is skipped when the reader already moved further than this from the top. */
export const RESTORE_SKIP_THRESHOLD = 50;

/** One piece of an extracted article, in document order. */
export interface ArticleBlock {
  kind: 'heading' | 'paragraph' | 'list' | 'quote' | 'pre' | 'image';
  text?: string;
  src?: string;
  alt?: string;
}

/** What the Reader View renders; stored under `autoscroll_article`. */
export interface ExtractedArticle {
  url: string;
  title: string;
  byline?: string;
  blocks: ArticleBlock[];
  /** Text visible on the source page when the reader pressed the button. */
  anchor?: string;
}

export const ARTICLE_KEY = 'autoscroll_article';

/**
 * One-shot intent flag: the Reader reads it on load and clears it, so a
 * "open and start reading" launch never makes a later manual open talk on its own.
 */
export const AUTOSTART_KEY = 'autoscroll_autostart';
