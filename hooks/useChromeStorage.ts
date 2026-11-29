
import { useState, useEffect, useCallback, SetStateAction } from 'react';
import type { ReaderSettings } from '../types';
import { DEFAULT_SETTINGS } from '../types';

const SYNC_KEY = 'readerSettings_sync';
const SYNC_ENABLED_KEY = 'syncEnabled';

/** chrome.storage.sync allows ~120 writes/min; a slider drag alone can exceed that. */
const SYNC_DEBOUNCE_MS = 2000;

let pendingSync: ReaderSettings | null = null;
let syncTimer: number | null = null;
let lastSyncedJson = '';

/** Runtime-only state must never travel to the cloud. */
function syncPayload(settings: ReaderSettings): ReaderSettings {
  return { ...settings, isScrolling: false };
}

async function isSyncEnabled(): Promise<boolean> {
  return new Promise((resolve) => {
    if (!(typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local)) {
      return resolve(false);
    }
    chrome.storage.local.get(SYNC_ENABLED_KEY, (result) => {
      resolve(result[SYNC_ENABLED_KEY] ?? true);
    });
  });
}

async function flushSync(): Promise<void> {
  if (syncTimer !== null) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  const next = pendingSync;
  pendingSync = null;
  if (!next) return;

  const payload = syncPayload(next);
  const json = JSON.stringify(payload);
  if (json === lastSyncedJson) return;

  const enabled = await isSyncEnabled();
  if (!enabled || !(typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync)) {
    return;
  }

  try {
    await chrome.storage.sync.set({ [SYNC_KEY]: payload });
    lastSyncedJson = json;
  } catch (error) {
    console.warn('AutoScroll Reader: Sync failed:', error);
  }
}

/** Coalesces bursts of setting changes into one cloud write. */
export function queueSync(settings: ReaderSettings): void {
  pendingSync = settings;
  if (syncTimer !== null) return;
  syncTimer = window.setTimeout(() => {
    syncTimer = null;
    void flushSync();
  }, SYNC_DEBOUNCE_MS);
}

async function syncFromCloud(): Promise<ReaderSettings | null> {
  const enabled = await isSyncEnabled();
  if (!enabled || !(typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync)) {
    return null;
  }
  
  try {
    const result = await chrome.storage.sync.get(SYNC_KEY);
    return result[SYNC_KEY] ?? null;
  } catch (error) {
    console.warn('AutoScroll Reader: Cloud sync read failed:', error);
    return null;
  }
}

export function useChromeStorage<T,>(
  key: string,
  defaultValue: T,
): [T, (newValue: SetStateAction<T>) => void] {
  const [value, setValue] = useState<T>(defaultValue);

  useEffect(() => {
    if (!(typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local)) {
      console.warn('chrome.storage.local is not available. Using default value.');
      return;
    }

    chrome.storage.local.get(key, async (result) => {
      if (chrome.runtime.lastError) {
        console.error(`Error getting storage key ${key}:`, chrome.runtime.lastError.message);
        return;
      }
      
      if (result[key] !== undefined) {
        setValue(result[key]);
      }
      
      if (key === 'readerSettings') {
        const cloudSettings = await syncFromCloud();
        if (cloudSettings) {
          const merged = {
            ...cloudSettings,
            isScrolling: result[key]?.isScrolling ?? false
          };
          setValue(merged as T);
          chrome.storage.local.set({ [key]: merged });
        }
      }
    });

    if (!chrome.storage.onChanged) {
      return;
    }

    const listener = (changes: { [key: string]: chrome.storage.StorageChange }, namespace: string) => {
      if (namespace === 'local' && changes[key]) {
        // The content script and other tabs write to local storage; keep the popup in sync.
        setValue((changes[key].newValue ?? defaultValue) as T);
        return;
      }
      if (namespace === 'sync' && key === 'readerSettings' && changes[SYNC_KEY]) {
        const newSettings = changes[SYNC_KEY].newValue as ReaderSettings;
        if (newSettings) {
          setValue(current => ({
            ...newSettings,
            isScrolling: (current as ReaderSettings)?.isScrolling ?? false
          } as T));
        }
      }
    };
    chrome.storage.onChanged.addListener(listener);

    return () => {
      chrome.storage.onChanged.removeListener(listener);
    };
  }, [key]);

  const setStoredValue = useCallback((newValue: SetStateAction<T>) => {
    setValue(currentValue => {
        const valueToStore = newValue instanceof Function ? newValue(currentValue) : newValue;

        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ [key]: valueToStore }, () => {
            if (chrome.runtime.lastError) {
              console.error(`Error setting storage key ${key}:`, chrome.runtime.lastError.message);
            }
          });
          
          if (key === 'readerSettings') {
            queueSync(valueToStore as ReaderSettings);
          }
        } else {
          console.warn('chrome.storage.local is not available. State will not be persisted.');
        }

        return valueToStore;
    });
  }, [key]);

  return [value, setStoredValue];
}


export const useReaderSettings = () => {
    const [settings, setSettings] = useChromeStorage<ReaderSettings>('readerSettings', DEFAULT_SETTINGS);

    const updateSettings = useCallback((newSettings: Partial<ReaderSettings>) => {
        setSettings(prevSettings => ({ ...prevSettings, ...newSettings }));
    }, [setSettings]);

    useEffect(() => {
        // The popup closes on blur; make sure a debounced write is not lost.
        const flush = () => { void flushSync(); };
        window.addEventListener('pagehide', flush);
        window.addEventListener('blur', flush);
        return () => {
            window.removeEventListener('pagehide', flush);
            window.removeEventListener('blur', flush);
            flush();
        };
    }, []);

    return [settings, updateSettings] as const;
};
