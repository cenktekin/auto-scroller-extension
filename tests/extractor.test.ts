import test from 'node:test';
import assert from 'node:assert/strict';
import { collapseWhitespace, linkDensity, scoreCandidate } from '../article-extractor.ts';
import { trimPositions } from '../positions.ts';
import type { PositionMap } from '../types.ts';

const fakeElement = (text: string, links: string[] = []): Element => ({
  textContent: text,
  querySelectorAll: (selector: string) => (selector === 'a'
    ? links.map((t) => ({ textContent: t }) as unknown as Element)
    : []),
} as unknown as Element);

test('collapseWhitespace flattens all whitespace runs', () => {
  assert.equal(collapseWhitespace('  a \n\t b   c '), 'a b c');
  assert.equal(collapseWhitespace(null), '');
  assert.equal(collapseWhitespace(undefined), '');
});

test('linkDensity is 1 for an empty container and 0 without links', () => {
  assert.equal(linkDensity(fakeElement('')), 1);
  assert.equal(linkDensity(fakeElement('uzun bir metin burada duruyor')), 0);
});

test('linkDensity measures the share of link text', () => {
  const el = fakeElement('abcd efgh', ['ab']);
  assert.equal(linkDensity(el), 2 / 9);
});

test('scoreCandidate rejects short containers', () => {
  assert.equal(scoreCandidate(fakeElement('just a few words')), 0);
});

test('scoreCandidate rewards long, link-free text', () => {
  const score = scoreCandidate(fakeElement('kelime '.repeat(200)));
  assert.equal(score, 200);
});

test('scoreCandidate penalizes navigation containers', () => {
  const text = 'kelime '.repeat(200);
  const nav = fakeElement(text, ['link '.repeat(100)]);
  assert.ok(scoreCandidate(nav) < 150);
});

test('trimPositions keeps the newest entries', () => {
  const map: PositionMap = {};
  for (let i = 0; i < 4; i++) {
    map[`https://x/${i}`] = {
      urlKey: `https://x/${i}`,
      scrollTop: i,
      progress: 0.5,
      scrollHeight: 1000,
      title: 't',
      readingMode: false,
      updatedAt: i,
    };
  }
  assert.deepEqual(Object.keys(trimPositions(map, 2)).sort(), ['https://x/2', 'https://x/3']);
});
