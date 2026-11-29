import type { ArticleBlock, ExtractedArticle } from './types';

/** Elements that carry article text; everything else is skipped. */
const BLOCK_SELECTOR = 'h1,h2,h3,h4,p,li,blockquote,pre,img';
const SKIP_SELECTOR = 'nav,aside,footer,header,form,button,[role="navigation"],[aria-hidden="true"]';
const OWN_PREFIX = 'autoscroll-';
const MIN_IMAGE_PX = 100;

/** A nested candidate must keep this share of the winner's score to replace it. */
const NESTED_KEEP_RATIO = 0.85;

/** Text with more link characters than this is navigation, not prose. */
const MAX_BLOCK_LINK_DENSITY = 0.5;

export function collapseWhitespace(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

/** Link characters divided by text characters: navigational containers score high. */
export function linkDensity(element: Element): number {
  const text = collapseWhitespace(element.textContent);
  if (!text) return 1;
  let linkChars = 0;
  element.querySelectorAll('a').forEach((a) => {
    linkChars += collapseWhitespace(a.textContent).length;
  });
  return linkChars / text.length;
}

/** A container is a good article candidate when it holds a lot of non-link text. */
export function scoreCandidate(element: Element): number {
  const words = collapseWhitespace(element.textContent).split(' ').filter(Boolean).length;
  if (words < 120) return 0;
  return words * (1 - linkDensity(element));
}

/**
 * Picks the densest content container. A wrapper that also carries the site menu
 * can outscore the article body by a hair (measured: main 639 vs body 632 on
 * dunya.com), so a nested candidate that keeps most of the text wins.
 */
export function findArticleRoot(doc: Document): Element | null {
  const candidates = Array.from(doc.querySelectorAll('article, main, [role="main"], section, div'));
  const scored: Array<{ el: Element; score: number }> = [];
  for (const el of candidates) {
    const score = scoreCandidate(el);
    if (score > 0) scored.push({ el, score });
  }
  if (!scored.length) return null;

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];

  // Among the winner's descendants, prefer the tightest one that still holds
  // most of the text: that drops the menu shell around a clean article body.
  let chosen = best;
  for (const candidate of scored.slice(1)) {
    if (!best.el.contains(candidate.el)) continue;
    if (candidate.score < best.score * NESTED_KEEP_RATIO) continue;
    if (chosen.el === best.el || chosen.el.contains(candidate.el)) {
      chosen = candidate;
    }
  }

  return chosen.el;
}

export function isOwnOverlay(element: Element): boolean {
  let node: Element | null = element;
  while (node) {
    if (node.id?.startsWith(OWN_PREFIX) || node.className?.toString().includes(OWN_PREFIX)) return true;
    node = node.parentElement;
  }
  return false;
}

export function resolveImageSrc(img: HTMLImageElement): string | null {
  const src = img.currentSrc || img.src || img.getAttribute('data-src') || '';
  if (!src) return null;
  try {
    const url = new URL(src, document.baseURI);
    return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'data:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Converts the selected root into ordered, de-duplicated blocks. */
export function collectBlocks(root: Element): ArticleBlock[] {
  const blocks: ArticleBlock[] = [];
  const seen = new Set<string>();
  const nodes = Array.from(root.querySelectorAll(BLOCK_SELECTOR));

  for (const node of nodes) {
    if (node.closest(SKIP_SELECTOR) || isOwnOverlay(node)) continue;

    if (node.tagName === 'IMG') {
      const img = node as HTMLImageElement;
      const rect = img.getBoundingClientRect();
      const src = resolveImageSrc(img);
      if (!src || rect.width < MIN_IMAGE_PX) continue;
      if (seen.has(src)) continue;
      seen.add(src);
      blocks.push({ kind: 'image', src, alt: collapseWhitespace(img.alt) });
      continue;
    }

    const text = collapseWhitespace(node.textContent);
    if (text.length < 2) continue;
    // Whitespace-only nodes survive collapseWhitespace as ""; they must not become
    // empty blocks (they would be silent "sentences" during read-aloud).
    if (!text) continue;
    // Menus and tag clouds are lists of links; they are never read aloud.
    if (node.tagName === 'LI' && linkDensity(node) > MAX_BLOCK_LINK_DENSITY) continue;
    if (linkDensity(node) > MAX_BLOCK_LINK_DENSITY && node.querySelector('a')) continue;
    // A visible image can add its caption/alt text again through a nested node.
    if (seen.has(`text:${text}`)) continue;

    const kind = blockKindFor(node.tagName);
    const key = `${kind}:${text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    seen.add(`text:${text}`);
    blocks.push({ kind, text });
  }

  return blocks;
}

function blockKindFor(tagName: string): ArticleBlock['kind'] {
  switch (tagName) {
    case 'H1':
    case 'H2':
    case 'H3':
    case 'H4':
      return 'heading';
    case 'LI':
      return 'list';
    case 'BLOCKQUOTE':
      return 'quote';
    case 'PRE':
      return 'pre';
    default:
      return 'paragraph';
  }
}

export function extractArticle(doc: Document = document, url: string = location.href): ExtractedArticle | null {
  const root = findArticleRoot(doc);
  if (!root) return null;

  const title =
    collapseWhitespace(doc.querySelector('h1')?.textContent) ||
    collapseWhitespace(doc.querySelector('meta[property="og:title"]')?.getAttribute('content')) ||
    collapseWhitespace(doc.title);

  // The page repeats the H1 inside the body; the reader renders it as the title.
  const blocks = collectBlocks(root).filter(
    (block) => !(block.kind === 'heading' && collapseWhitespace(block.text) === title),
  );

  const words = blocks.reduce((sum, b) => sum + (b.text ? b.text.split(' ').length : 0), 0);
  if (words < 120) return null;

  const byline =
    collapseWhitespace(doc.querySelector('[rel="author"], [class*="author" i]')?.textContent) || undefined;

  return { url, title, byline, blocks, anchor: anchorFor(doc, root) };
}

/** Chars of text-fragment text decoded from the URL hash (`#:~:text=`). */
function textFragmentAnchor(hash: string): string | undefined {
  const match = hash.match(/[#&]?:~:text=([^&]*)/);
  if (!match) return undefined;
  const decoded = decodeURIComponent(match[1].replace(/\+/g, ' '));
  // Google emits `start,end[,prefix]`: the reader wants `start`.
  const first = collapseWhitespace(decoded.split(',')[0]);
  return first.length >= 8 ? first : undefined;
}

/** The text the reader selected on the source page, if anything. */
function selectionAnchor(doc: Document): string | undefined {
  const text = collapseWhitespace(doc.getSelection()?.toString());
  return text.length >= 8 ? text.slice(0, 90) : undefined;
}

/**
 * The paragraph the reader wants to start from. Reader View uses it to open at
 * the same place. Scoped to the article root: looking at the whole document
 * matched the site menu on semazen.net, which the Reader does not render.
 */
export function visibleAnchor(doc: Document, root?: Element): string | undefined {
  // Document metrics only: the viewport height lives here too, and it keeps this
  // testable outside a browser (the extractor runs in a content script as well).
  const viewportHeight = doc.documentElement.clientHeight || 900;
  // Looking at the whole document matched the site menu (semazen.net): only
  // text that actually reaches the Reader is a valid anchor.
  const scope = root ?? doc.querySelector('article, main, [role="main"]') ?? doc.body;
  if (!scope) return undefined;
  const nodes = Array.from(scope.querySelectorAll('p, li, blockquote')).filter((node) => !isOwnOverlay(node));
  let best: { text: string; score: number } | undefined;

  for (const node of nodes) {
    const text = collapseWhitespace(node.textContent);
    if (text.length < 40) continue;
    const rect = node.getBoundingClientRect();
    if (rect.height <= 0 || rect.bottom <= 0 || rect.top >= viewportHeight) continue;
    // The paragraph closest to the middle of the screen is the one being read.
    const centre = rect.top + rect.height / 2;
    const score = Math.abs(centre - viewportHeight / 2) - text.length / 1000;
    if (!best || score < best.score) best = { text, score };
  }

  // Only the first 80 chars: enough to locate the block, cheap to store.
  return best?.text.slice(0, 80);
}

/** Precedence: an explicit selection, then a `#:~:text` fragment, then the viewport centre. */
export function anchorFor(doc: Document, root: Element | null, hash = doc.location.hash): string | undefined {
  return selectionAnchor(doc) ?? textFragmentAnchor(hash) ?? visibleAnchor(doc, root ?? undefined);
}
