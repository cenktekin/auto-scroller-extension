import type { ArticleBlock, ExtractedArticle, ReaderSettings } from './types';
import { ARTICLE_KEY, AUTOSTART_KEY, DEFAULT_SETTINGS, POSITIONS_KEY, SPEECH_RATE_DEFAULT, SPEECH_RATE_MAX, SPEECH_RATE_MIN, SPEECH_RATE_STEP, SPEED_MAX, SPEED_STEP } from './types';
import { clampSpeechRate, clampSpeed, formatSpeed, formatSpeechRate } from './utils';
import { normalizeUrl, progressFor, scrollTopFor, shouldRestore } from './positions';
import { ReaderSpeech } from './reader-speech';
import { SpeechPlayer } from './speech-player';

const BASE_SPEED_PPS = 12;
const SAVE_DEBOUNCE_MS = 1200;

let settings: ReaderSettings = { ...DEFAULT_SETTINGS };
let article: ExtractedArticle | null = null;
let isScrolling = false;
let rafId: number | null = null;
let lastTs: number | null = null;
let subpixelRemainder = 0;
let saveTimer: number | null = null;
let speech: ReaderSpeech | null = null;

const el = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const scroller = (): HTMLElement => (document.scrollingElement as HTMLElement) || document.documentElement;

function renderBlocks(blocks: ArticleBlock[]): { fragment: DocumentFragment; elements: Array<HTMLElement | null> } {
  const frag = document.createDocumentFragment();
  const elements: Array<HTMLElement | null> = [];
  let list: HTMLElement | null = null;

  for (const block of blocks) {
    if (block.kind !== 'list' && list) {
      frag.appendChild(list);
      list = null;
    }

    switch (block.kind) {
      case 'heading': {
        const h = document.createElement('h2');
        h.textContent = block.text ?? '';
        frag.appendChild(h);
        elements.push(h);
        break;
      }
      case 'list': {
        if (!list) list = document.createElement('ul');
        const li = document.createElement('li');
        li.textContent = block.text ?? '';
        list.appendChild(li);
        elements.push(li);
        break;
      }
      case 'quote': {
        const q = document.createElement('blockquote');
        q.textContent = block.text ?? '';
        frag.appendChild(q);
        elements.push(q);
        break;
      }
      case 'pre': {
        const pre = document.createElement('pre');
        pre.textContent = block.text ?? '';
        frag.appendChild(pre);
        elements.push(pre);
        break;
      }
      case 'image': {
        const figure = document.createElement('figure');
        const img = document.createElement('img');
        img.src = block.src ?? '';
        img.alt = block.alt ?? '';
        img.loading = 'lazy';
        img.decoding = 'async';
        figure.appendChild(img);
        if (block.alt) {
          const cap = document.createElement('figcaption');
          cap.textContent = block.alt;
          figure.appendChild(cap);
        }
        frag.appendChild(figure);
        elements.push(null);
        break;
      }
      default: {
        const p = document.createElement('p');
        p.textContent = block.text ?? '';
        frag.appendChild(p);
        elements.push(p);
      }
    }
  }

  if (list) frag.appendChild(list);
  return { fragment: frag, elements };
}

function showStatus(message: string, sourceUrl?: string): void {
  const status = el('status');
  if (!status) return;
  status.replaceChildren();
  status.textContent = message;
  if (sourceUrl) {
    const link = document.createElement('a');
    link.href = sourceUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Makaleyi kaynak sayfada aç';
    status.append(' ', link);
  }
  status.hidden = false;
}

/**
 * Exact line boxes of the article text in document coordinates, so the reading
 * guide can sit on a real text line instead of a blind viewport percentage.
 */
interface TextLine {
  docTop: number;
  height: number;
}

let lineCache: TextLine[] | null = null;
let cacheHeight = 0;

function invalidateLineCache(): void {
  lineCache = null;
}

function buildLineCache(): TextLine[] {
  const main = el('article');
  const lines: TextLine[] = [];
  if (!main) return lines;

  const scrollY = window.scrollY;
  const range = document.createRange();
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);

  let node: Node | null = walker.nextNode();
  while (node) {
    if (node.textContent && node.textContent.trim()) {
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.height <= 0) continue;
        lines.push({ docTop: rect.top + scrollY, height: rect.height });
      }
    }
    node = walker.nextNode();
  }

  lines.sort((a, b) => a.docTop - b.docTop);
  cacheHeight = document.documentElement.scrollHeight;
  lineCache = lines;
  return lines;
}

function textLines(): TextLine[] {
  if (lineCache && cacheHeight === document.documentElement.scrollHeight) return lineCache;
  return buildLineCache();
}

/** The line box whose centre is closest to the requested viewport position. */
function nearestTextLineCenter(desiredViewportY: number): number | null {
  const scrollY = window.scrollY;
  const lines = textLines();
  if (!lines.length) return null;

  let best: TextLine | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const line of lines) {
    const center = line.docTop + line.height / 2 - scrollY;
    const distance = Math.abs(center - desiredViewportY);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = line;
    }
  }
  // Half a screen away is not "the line you are reading" — keep the raw position.
  if (!best || bestDistance > window.innerHeight * 0.4) return null;
  return best.docTop + best.height / 2 - scrollY;
}

/** Focus line is ours to draw, so every appearance setting from the popup must apply. */
function applyFocusLine(): void {
  const line = el('focus-line');
  if (!line) return;

  const opacity = Math.min(1, Math.max(0, settings.lineOpacity / 100));
  const desired = (window.innerHeight * Math.min(90, Math.max(10, settings.focusLinePosition))) / 100;
  const snapped = isScrolling ? nearestTextLineCenter(desired) : null;
  const center = snapped ?? desired;

  Object.assign(line.style, {
    // `center` drives the line, so a thick guide stays centred on the text row.
    top: `${center}px`,
    transform: 'translateY(-50%)',
    height: `${Math.max(1, settings.lineThickness)}px`,
    background: settings.lineColor,
    opacity: String(opacity),
    boxShadow: `0 0 8px ${settings.lineColor}`,
    visibility: isScrolling ? 'visible' : 'hidden',
  });
}

function updateUi(): void {
  const btn = el('toggle-scroll');
  if (btn) {
    btn.textContent = isScrolling ? 'Stop' : 'Start';
    btn.setAttribute('aria-pressed', String(isScrolling));
  }
  const dir = el('dir');
  if (dir) dir.textContent = settings.scrollDirection === 'up' ? '↑ Up' : '↓ Down';
  const speed = el('speed');
  if (speed) speed.textContent = `Speed: ${formatSpeed(settings.scrollSpeed)}`;
  applyFocusLine();
}

function updateProgress(): void {
  const bar = el('progress');
  if (!bar) return;
  const max = Math.max(1, scroller().scrollHeight - window.innerHeight);
  bar.style.width = `${Math.min(100, (scroller().scrollTop / max) * 100)}%`;
  // The guide follows the text while scrolling, so it must keep snapping to a line.
  if (isScrolling) applyFocusLine();
}

function step(now: number): void {
  if (!isScrolling) { rafId = null; return; }
  const dt = lastTs === null ? 1 / 60 : Math.max(0, (now - lastTs) / 1000);
  lastTs = now;

  const pps = BASE_SPEED_PPS * settings.scrollSpeed;
  if (pps === 0) { rafId = requestAnimationFrame(step); return; }

  const target = scroller();
  const max = Math.max(0, target.scrollHeight - window.innerHeight);
  const direction = settings.scrollDirection === 'up' ? -1 : 1;
  const delta = direction * pps * dt + subpixelRemainder;
  const intDelta = delta > 0 ? Math.floor(delta) : Math.ceil(delta);
  subpixelRemainder = delta - intDelta;

  if (intDelta !== 0) target.scrollTop = Math.max(0, Math.min(target.scrollTop + intDelta, max));

  const atBoundary = direction > 0 ? target.scrollTop >= max : target.scrollTop <= 0;
  if (atBoundary) {
    stop();
    return;
  }
  rafId = requestAnimationFrame(step);
}

function start(): void {
  if (rafId !== null) return;
  isScrolling = true;
  lastTs = null;
  subpixelRemainder = 0;
  updateUi();
  rafId = requestAnimationFrame(step);
}

function stop(): void {
  isScrolling = false;
  if (rafId !== null) cancelAnimationFrame(rafId);
  rafId = null;
  lastTs = null;
  subpixelRemainder = 0;
  updateUi();
}

function toggle(): void {
  isScrolling ? stop() : start();
}

function persistSettings(): void {
  chrome.storage?.local?.set?.({ readerSettings: { ...settings, isScrolling: false } });
}

/** Set by `setupSpeechControls` so a launch intent can refresh the Oku button too. */
let refreshSpeechControls: (() => void) | null = null;

/** Starts read-aloud from the sentence the reading guide is crossing. */
function startSpeakingFromGuide(voiceName?: string): void {
  speech?.start(voiceName || settings.voiceName || undefined, speechStartIndex(speech));
}

/**
 * Chrome blocks `speechSynthesis.speak()` in a tab without user activation
 * (autoplay policy). A context-menu launch can land in that state, so instead of
 * staying silent the Reader says what to press.
 */
function showSpeechBlockedHint(): void {
  if (document.getElementById('speech-hint')) return;
  const hint = document.createElement('div');
  hint.id = 'speech-hint';
  hint.textContent = 'Tarayıcı sesli okumayı kendiliğinden başlatmadı — 🔊 Oku veya L ile başlat.';
  document.body.append(hint);
  setTimeout(() => hint.remove(), 12000);
}

/** Wire the read-aloud buttons, voice picker and L/K shortcuts. */
function setupSpeechControls(): void {
  const speakBtn = el<HTMLButtonElement>('speak');
  const pauseBtn = el<HTMLButtonElement>('speak-pause');
  const voiceWrap = el('voice-wrap');
  const voiceSelect = el<HTMLSelectElement>('voice');

  if (!speech?.sentenceCount) {
    speakBtn?.setAttribute('disabled', 'true');
    speakBtn?.setAttribute('title', 'Bu makalede okunacak metin yok');
    return;
  }

  const refresh = (): void => {
    const speaking = speech?.isSpeaking ?? false;
    if (speakBtn) {
      speakBtn.textContent = speaking ? '⏹ Durdur' : '🔊 Oku';
      speakBtn.setAttribute('aria-pressed', String(speaking));
    }
    if (pauseBtn) {
      pauseBtn.hidden = !speaking;
      pauseBtn.textContent = speech?.isPaused ? '▶' : '⏸';
    }
    const rateSelect = el<HTMLSelectElement>('speak-rate');
    if (rateSelect) ensureRateOption(rateSelect, clampSpeechRate(settings.speechRate ?? SPEECH_RATE_DEFAULT));
  };
  refreshSpeechControls = refresh;

  /** Pace presets: fast enough to reach 2.5x without thirty clicks. */
  function buildRateOptions(): void {
    const select = el<HTMLSelectElement>('speak-rate');
    if (!select || select.options.length) return;
    for (let rate = SPEECH_RATE_MIN; rate <= SPEECH_RATE_MAX + 1e-9; rate += 0.25) {
      const option = document.createElement('option');
      option.value = String(clampSpeechRate(rate));
      option.textContent = `${formatSpeechRate(rate)}×`;
      select.append(option);
    }
  }

  /** `[`/`]` can land between presets: add the value so the select never goes blank. */
  function ensureRateOption(select: HTMLSelectElement, rate: number): void {
    const value = String(rate);
    if (!Array.from(select.options).some((option) => option.value === value)) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = `${formatSpeechRate(rate)}×`;
      select.append(option);
    }
    select.value = value;
  }

  buildRateOptions();
  ensureRateOption(el<HTMLSelectElement>('speak-rate')!, clampSpeechRate(settings.speechRate ?? SPEECH_RATE_DEFAULT));

  el<HTMLSelectElement>('speak-rate')?.addEventListener('change', (event) => {
    const value = Number((event.target as HTMLSelectElement).value);
    setSpeechRate(value);
  });

  /** Changing the pace mid-sentence restarts from the current sentence. */
  const setSpeechRate = (value: number): void => {
    const next = clampSpeechRate(value);
    if (next === settings.speechRate) return;
    settings.speechRate = next;
    persistSettings();
    speech?.setRate(next);
    refresh();
  };

  void speech?.availableVoices().then((voices) => {
    if (!voiceSelect || !voiceWrap) return;
    const turkish = voices.length ? voices : window.speechSynthesis?.getVoices() ?? [];
    if (!turkish.length) return;
    voiceSelect.replaceChildren(
      ...turkish.map((voice) => {
        const option = document.createElement('option');
        option.value = voice.name;
        option.textContent = `${voice.name}${voice.localService ? '' : ' ☁'}`;
        return option;
      }),
    );
    voiceWrap.hidden = false;
    // Restore the voice the reader chose last time.
    if (settings.voiceName && turkish.some((v) => v.name === settings.voiceName)) {
      voiceSelect.value = settings.voiceName;
    }
  });

  const speak = (): void => {
    startSpeakingFromGuide(voiceSelect?.value);
  };

  speakBtn?.addEventListener('click', () => {
    if (speech?.isSpeaking) {
      speech.stop();
    } else {
      speak();
    }
    refresh();
  });

  pauseBtn?.addEventListener('click', () => {
    speech?.togglePause();
    refresh();
  });

  voiceSelect?.addEventListener('change', () => {
    settings.voiceName = voiceSelect.value || undefined;
    persistSettings();
    speech?.switchTo({ voiceName: voiceSelect.value || undefined });
    refresh();
  });

  // Stopping the page must stop the speech: nothing should talk in the background.
  window.addEventListener('pagehide', () => { speech?.stop(); });

  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
    if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      if (speech?.isSpeaking) speech.stop();
      else speak();
      refresh();
      return;
    }
    if (e.key === 'k' || e.key === 'K') {
      if (!speech?.isSpeaking) return;
      e.preventDefault();
      speech.togglePause();
      refresh();
      return;
    }
    // [ and ] change the reading pace, like a media player.
    if (e.key === '[' || e.key === ']') {
      e.preventDefault();
      const current = settings.speechRate ?? SPEECH_RATE_DEFAULT;
      setSpeechRate(current + (e.key === ']' ? SPEECH_RATE_STEP : -SPEECH_RATE_STEP));
    }
  });

  refresh();
}

/** Opens the article at the paragraph the source page was showing. */
function scrollToAnchor(anchor: string | undefined): boolean {
  if (!anchor) return false;
  const main = el('article');
  if (!main) return false;

  const needle = anchor.slice(0, 40);
  const candidates = Array.from(main.querySelectorAll('p, li, blockquote, h2'));

  // Prefer an exact continuation, then fall back to the first common prefix.
  const target =
    candidates.find((node) => (node.textContent ?? '').includes(needle)) ??
    candidates.find((node) => {
      const text = node.textContent ?? '';
      for (let len = Math.min(40, text.length); len >= 12; len -= 4) {
        if (text.startsWith(anchor.slice(0, len))) return true;
      }
      return false;
    });

  if (!target) return false;
  target.scrollIntoView({ block: 'center' });
  return true;
}

/**
 * What read-aloud should start from: the line the reading guide is crossing. That
 * covers all three ways of arriving — a `#:~:text` anchor, a saved position from
 * yesterday, or plain scrolling.
 */
function speechStartIndex(speech: ReaderSpeech | null): number {
  if (!speech?.sentenceCount) return 0;
  const guideY = (window.innerHeight * Math.min(90, Math.max(10, settings.focusLinePosition))) / 100;
  const snapped = nearestTextLineCenter(guideY);
  return speech.sentenceIndexAtLine(snapped ?? guideY);
}

async function loadArticle(): Promise<ExtractedArticle | null> {
  const raw = await chrome.storage?.local?.get?.(ARTICLE_KEY);
  article = (raw?.[ARTICLE_KEY] as ExtractedArticle) ?? null;
  if (!article || !article.blocks.length) {
    showStatus('Bu sayfa Reader View için çıkarılamadı. Makaleyi kaynak sayfada okuyabilirsin.', article?.url);
    return null;
  }

  const main = el('article');
  if (!main) return null;

  const title = document.createElement('h1');
  title.textContent = article.title;
  main.append(title);
  if (article.byline) {
    const byline = document.createElement('div');
    byline.id = 'byline';
    byline.textContent = article.byline;
    main.append(byline);
  }
  const rendered = renderBlocks(article.blocks);
  main.append(rendered.fragment);
  main.hidden = false;
  el('status')?.setAttribute('hidden', 'true');

  speech = new ReaderSpeech(rendered.elements, article.blocks, {
    // Speech pace is its own setting: scroll speed is px/s, speech is words/s.
    rate: clampSpeechRate(settings.speechRate ?? SPEECH_RATE_DEFAULT),
    volume: 1,
    onSentence: (element) => {
      // The reading guide follows the spoken sentence.
      const rect = element.getBoundingClientRect();
      const desired = rect.top + rect.height / 2;
      if (desired < window.innerHeight * 0.15 || desired > window.innerHeight * 0.85) {
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    },
  });
  setupSpeechControls();

  const source = el<HTMLAnchorElement>('source');
  if (source) source.href = article.url;
  document.title = `${article.title} — Reader View`;
  return article;
}

function positionKey(): string | null {
  return article ? normalizeUrl(article.url) : null;
}

function savePositionNow(): void {
  const key = positionKey();
  if (!key) return;
  if (saveTimer !== null) { clearTimeout(saveTimer); saveTimer = null; }
  const target = scroller();
  chrome.storage?.local?.get?.(POSITIONS_KEY).then((raw) => {
    const map = (raw?.[POSITIONS_KEY] as Record<string, unknown>) ?? {};
    map[key] = {
      urlKey: key,
      scrollTop: Math.round(target.scrollTop),
      progress: progressFor(target.scrollTop, target.scrollHeight, window.innerHeight),
      scrollHeight: target.scrollHeight,
      title: article?.title.slice(0, 120) ?? '',
      readingMode: true,
      updatedAt: Date.now(),
    };
    chrome.storage?.local?.set?.({ [POSITIONS_KEY]: map });
  });
}

function savePositionSoon(): void {
  if (saveTimer !== null) return;
  saveTimer = window.setTimeout(() => { saveTimer = null; savePositionNow(); }, SAVE_DEBOUNCE_MS);
}

/** Returns true when a saved position was applied. */
async function restorePosition(): Promise<boolean> {
  const key = positionKey();
  if (!key) return false;
  const raw = await chrome.storage?.local?.get?.(POSITIONS_KEY);
  const saved = (raw?.[POSITIONS_KEY] as Record<string, { progress: number }>)?.[key];
  if (!saved || !shouldRestore(saved, 0)) return false;

  // Wait for images to settle the page height before jumping.
  let last = scroller().scrollHeight;
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 200));
    const h = scroller().scrollHeight;
    if (h === last && h > window.innerHeight) break;
    last = h;
  }
  if (scroller().scrollTop > 50) return false;
  scroller().scrollTop = scrollTopFor(saved.progress, scroller().scrollHeight, window.innerHeight);
  updateProgress();
  return true;
}

async function loadSettings(): Promise<void> {
  const raw = await chrome.storage?.local?.get?.('readerSettings');
  if (raw?.readerSettings) {
    settings = { ...settings, ...(raw.readerSettings as ReaderSettings), isScrolling: false };
    settings.scrollSpeed = clampSpeed(settings.scrollSpeed);
  }
}

/** Opens the settings popup without leaving the reader page. */
async function openSettings(): Promise<void> {
  try {
    await chrome.action.openPopup();
    return;
  } catch {
    // No focused browser window (or an older build): fall back to a popup window.
  }
  try {
    await chrome.windows.create({
      url: chrome.runtime.getURL('index.html'),
      type: 'popup',
      width: 360,
      height: 720,
    });
  } catch (error) {
    console.warn('AutoScroll Reader: could not open settings popup:', error);
  }
}

/** Settings changed in the popup must apply here without a reload. */
function watchSettings(): void {
  if (!chrome.storage?.onChanged) return;
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace !== 'local' || !changes.readerSettings) return;
    const next = changes.readerSettings.newValue as ReaderSettings | undefined;
    if (!next) return;
    settings = { ...settings, ...next, isScrolling };
    settings.scrollSpeed = clampSpeed(settings.scrollSpeed);
    updateUi();
  });
}

function wireToolbar(): void {
  el('toggle-scroll')?.addEventListener('click', () => toggle());
  el('settings')?.addEventListener('click', () => { void openSettings(); });
  el('dir')?.addEventListener('click', () => {
    settings.scrollDirection = settings.scrollDirection === 'up' ? 'down' : 'up';
    updateUi();
    persistSettings();
  });

  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); toggle(); return; }
    const inc = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd';
    const dec = e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract';
    if (!inc && !dec) return;
    e.preventDefault();
    const next = clampSpeed(settings.scrollSpeed + (inc ? SPEED_STEP : -SPEED_STEP));
    if (next === settings.scrollSpeed) return;
    settings.scrollSpeed = next;
    if (settings.scrollSpeed > SPEED_MAX) settings.scrollSpeed = SPEED_MAX;
    updateUi();
    persistSettings();
  }, { capture: true });

  window.addEventListener('scroll', () => {
    updateProgress();
    savePositionSoon();
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') savePositionNow();
  });
  window.addEventListener('pagehide', () => savePositionNow());

  // Lazy images and late webfonts shift every line box: rebuild before the next snap.
  window.addEventListener('load', invalidateLineCache);
  window.addEventListener('resize', invalidateLineCache);
  document.querySelectorAll('main img').forEach((img) => {
    img.addEventListener('load', invalidateLineCache);
    img.addEventListener('error', invalidateLineCache);
  });
}

/** Reads and clears the launch intent so it applies to exactly one opening. */
async function consumeAutostart(): Promise<string | null> {
  const raw = await chrome.storage?.local?.get?.(AUTOSTART_KEY);
  const intent = (raw?.[AUTOSTART_KEY] as string | undefined) ?? null;
  if (intent) await chrome.storage?.local?.remove?.(AUTOSTART_KEY);
  return intent;
}

(async () => {
  await loadSettings();
  const intent = await consumeAutostart();
  const loaded = await loadArticle();
  wireToolbar();
  watchSettings();
  updateUi();
  updateProgress();
  // A saved position (from an earlier session) beats the source page's anchor.
  const restored = await restorePosition();
  if (!restored && loaded) scrollToAnchor(loaded.anchor);
  updateProgress();
  if (loaded) savePositionSoon();
  // "Open in Reader View and read aloud" must speak from the line now under the guide.
  // The voice catalogue is empty on the first read, so wait for it: otherwise the
  // utterance falls back to the OS default instead of the Turkish voice.
  if (loaded && intent === 'speak') {
    void SpeechPlayer.waitForVoices().then(() => {
      startSpeakingFromGuide();
      refreshSpeechControls?.();
      // The intent promised talking: if the browser stayed silent, say how to start it.
      setTimeout(() => {
        const synth = window.speechSynthesis;
        if (!synth || (!synth.speaking && !synth.pending)) {
          // Nothing is talking, so the Oku button must not claim otherwise.
          if (!speech?.isSpeaking) refreshSpeechControls?.();
          showSpeechBlockedHint();
        }
      }, 1200);
    });
  }
})();
