import type { ArticleBlock } from './types';

export interface Sentence {
  text: string;
  blockIndex: number;
  /** Char offsets inside the block's full text, so a boundary can be mapped back. */
  startInBlock: number;
  endInBlock: number;
}

export interface TextPiece {
  node: Text;
  start: number;
  end: number;
}

/** Sentence ends: punctuation followed by whitespace or the end of the block. */
const SENTENCE_BREAK = /[.!?…]+["'’”»)]?(?=\s|$)/g;

/** Fragments shorter than this are glued to the next one ("Dr." / "Prof." / initials). */
const MIN_SENTENCE_WORDS = 4;

/** A merged sentence never grows past this, so a pause still happens regularly. */
const MAX_SENTENCE_CHARS = 320;

/** Splits an overlong sentence on commas so one utterance is never a paragraph. */
const CLAUSE_BREAK = /[,;:]\s+/g;

const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** Cuts [start, end) into clause-sized pieces when it exceeds MAX_SENTENCE_CHARS. */
function splitLongPiece(source: string, start: number, end: number): { start: number; end: number }[] {
  if (end - start <= MAX_SENTENCE_CHARS) return [{ start, end }];

  // Prefer clause punctuation, but never return a piece that is still too long.
  const cuts: number[] = [start];
  const text = source.slice(start, end);
  for (const match of text.matchAll(CLAUSE_BREAK)) {
    cuts.push(start + (match.index ?? 0) + match[0].length);
  }
  cuts.push(end);

  const pieces: { start: number; end: number }[] = [];
  let from = start;
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] - from >= MAX_SENTENCE_CHARS * 0.6) {
      pieces.push({ start: from, end: cuts[i] });
      from = cuts[i];
    }
  }
  if (from < end) pieces.push({ start: from, end });

  // A wall of words with no punctuation: break on spaces.
  return pieces.flatMap(({ start: s, end: e }) => {
    if (e - s <= MAX_SENTENCE_CHARS) return [{ start: s, end: e }];
    const out: { start: number; end: number }[] = [];
    let cursor = s;
    while (cursor < e) {
      let next = Math.min(cursor + MAX_SENTENCE_CHARS, e);
      if (next < e) {
        const space = source.lastIndexOf(' ', next);
        if (space > cursor) next = space + 1;
      }
      out.push({ start: cursor, end: next });
      cursor = next;
    }
    return out;
  });
}

/**
 * Splits one block into sentences, tracking exact offsets inside the block.
 * Fragments too short to be a sentence are merged forward: speaking "Dr." on its
 * own costs a fixed per-utterance delay and sounds like a stutter.
 */
export function splitSentences(block: ArticleBlock): { text: string; start: number; end: number }[] {
  const source = block.text ?? '';
  if (!source.trim()) return [];

  const raw: { start: number; end: number }[] = [];
  let from = 0;
  for (const match of source.matchAll(SENTENCE_BREAK)) {
    const end = (match.index ?? 0) + match[0].length;
    raw.push({ start: from, end });
    from = end;
  }
  if (from < source.length) raw.push({ start: from, end: source.length });

  const merged: { start: number; end: number }[] = [];
  for (const piece of raw) {
    const text = source.slice(piece.start, piece.end).trim();
    if (!text) continue;

    const previous = merged[merged.length - 1];
    const previousText = previous ? source.slice(previous.start, previous.end).trim() : '';
    const short = wordCount(previousText) < MIN_SENTENCE_WORDS;
    const fits = previousText.length + text.length <= MAX_SENTENCE_CHARS;
    if (previous && short && fits) {
      previous.end = piece.end;
      continue;
    }
    merged.push(...splitLongPiece(source, piece.start, piece.end));
  }

  return merged
    .map(({ start, end }) => {
      const raw = source.slice(start, end);
      const text = raw.trim();
      const offset = start + raw.indexOf(text);
      return { text, start: offset, end: offset + text.length };
    })
    .filter((piece) => piece.text.length > 0);
}

/** Flattens every sentence of an article into a single ordered list. */
export function buildSentences(blocks: ArticleBlock[]): Sentence[] {
  const sentences: Sentence[] = [];
  blocks.forEach((block, blockIndex) => {
    if (block.kind === 'image' || !block.text) return;
    for (const part of splitSentences(block)) {
      sentences.push({ text: part.text, blockIndex, startInBlock: part.start, endInBlock: part.end });
    }
  });
  return sentences;
}

/** Maps the element's text nodes with cumulative offsets, for boundary → Range. */
export function textPieces(element: Element): TextPiece[] {
  const pieces: TextPiece[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let node = walker.nextNode();
  while (node) {
    const text = node as Text;
    pieces.push({ node: text, start: offset, end: offset + text.data.length });
    offset += text.data.length;
    node = walker.nextNode();
  }
  return pieces;
}

/** Range covering [from, to) of the block's flattened text, or null when empty. */
export function rangeFor(pieces: TextPiece[], from: number, to: number): Range | null {
  const first = pieces.find((p) => from >= p.start && from < p.end);
  const last = pieces.find((p) => to > p.start && to <= p.end);
  if (!first || !last) return null;
  const range = document.createRange();
  range.setStart(first.node, Math.max(0, from - first.start));
  range.setEnd(last.node, Math.min(last.node.data.length, to - last.start));
  return range;
}
