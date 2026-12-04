import type { ChromeMessage, ExtractedArticle } from './types';
import { ARTICLE_KEY, AUTOSTART_KEY } from './types';

const READER_PAGE = 'reader.html';

interface ExtractResponse {
  success?: boolean;
  article?: ExtractedArticle;
  error?: string;
}

async function askContentScript(tabId: number): Promise<ExtractResponse | undefined> {
  try {
    return await chrome.tabs.sendMessage(tabId, { type: 'EXTRACT_ARTICLE' } as ChromeMessage);
  } catch {
    return undefined;
  }
}

/** Content scripts are not present on a freshly loaded tab, so inject once and retry. */
async function ensureContentScript(tabId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  } catch (error) {
    console.warn('AutoScroll Reader: content script injection failed:', error);
  }
}

/**
 * Extracts the current article and opens the Reader View page with it.
 * When extraction fails the page still opens and explains itself, so the source
 * page is never modified. `startSpeaking` makes the Reader begin read-aloud as
 * soon as the article renders, which is what the context-menu shortcut promises.
 */
export async function extractAndOpenReader(
  tabId: number,
  tabUrl?: string,
  tabTitle?: string,
  options: { startSpeaking?: boolean } = {},
): Promise<void> {
  let response = await askContentScript(tabId);
  if (!response) {
    await ensureContentScript(tabId);
    response = await askContentScript(tabId);
  }

  const article: ExtractedArticle = response?.article ?? {
    url: tabUrl ?? '',
    title: tabTitle ?? '',
    blocks: [],
  };

  await chrome.storage.local.set({
    [ARTICLE_KEY]: article,
    [AUTOSTART_KEY]: options.startSpeaking ? 'speak' : 'none',
  });
  await chrome.tabs.create({ url: chrome.runtime.getURL(READER_PAGE) });
}
