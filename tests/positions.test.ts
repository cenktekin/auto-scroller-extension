import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl, progressFor, scrollTopFor, shouldRestore, trimPositions } from '../positions.ts';
import type { PagePosition, PositionMap } from '../types.ts';

const entry = (updatedAt: number): PagePosition => ({
  urlKey: 'https://x/a/',
  scrollTop: updatedAt,
  progress: 0.5,
  scrollHeight: 1000,
  title: 't',
  readingMode: false,
  updatedAt,
});

test('normalizeUrl keeps origin and path, drops query and hash', () => {
  assert.equal(normalizeUrl('https://www.semazen.net/hz-mevlananin-hayati/'), 'https://www.semazen.net/hz-mevlananin-hayati/');
  assert.equal(normalizeUrl('https://x.com/a?utm_source=mail#h2'), 'https://x.com/a');
  assert.equal(normalizeUrl('https://x.com/a?token=secret'), 'https://x.com/a');
});

test('normalizeUrl rejects non-http schemes and bad input', () => {
  assert.equal(normalizeUrl('chrome-extension://abc/index.html'), null);
  assert.equal(normalizeUrl('file:///C:/a.html'), null);
  assert.equal(normalizeUrl(undefined), null);
  assert.equal(normalizeUrl(''), null);
});

test('progressFor maps scroll position to 0..1', () => {
  assert.equal(progressFor(0, 2000, 1000), 0);
  assert.equal(progressFor(500, 2000, 1000), 0.5);
  assert.equal(progressFor(9999, 2000, 1000), 1);
  assert.equal(progressFor(-40, 2000, 1000), 0);
});

test('progressFor is safe on an unscrollable page', () => {
  assert.equal(progressFor(120, 500, 1275), 0);
  assert.equal(progressFor(NaN, 2000, 1000), 0);
});

test('scrollTopFor returns the same place on the same layout and scales with height', () => {
  assert.equal(scrollTopFor(0.5, 2000, 1000), 500);
  assert.equal(scrollTopFor(0.5, 4000, 1000), 1500);
  assert.equal(scrollTopFor(1.4, 2000, 1000), 1000);
});

test('progressFor and scrollTopFor round-trip within px quantization', () => {
  const top = scrollTopFor(0.47, 132347, 1275);
  const back = progressFor(top, 132347, 1275);
  // Sub-pixel rounding is inherent: 1 px on a 131k px page is 0.000008 of progress.
  assert.ok(Math.abs(back - 0.47) < 0.0001, `expected ~0.47, got ${back}`);
});

test('shouldRestore skips untouched reads and finished articles', () => {
  assert.equal(shouldRestore({ progress: 0.47 }, 0), true);
  assert.equal(shouldRestore({ progress: 0.47 }, 400), false);
  assert.equal(shouldRestore({ progress: 0 }, 0), false);
  assert.equal(shouldRestore({ progress: 0.99 }, 0), true);
  assert.equal(shouldRestore(undefined, 0), false);
});

test('trimPositions keeps the newest entries', () => {
  const map: PositionMap = {};
  for (let i = 0; i < 5; i++) map[`https://x/${i}`] = entry(i);
  const trimmed = trimPositions(map, 3);
  assert.deepEqual(Object.keys(trimmed).sort(), ['https://x/2', 'https://x/3', 'https://x/4']);
});

test('trimPositions leaves a small map untouched', () => {
  const map: PositionMap = { 'https://x/1': entry(1) };
  assert.equal(trimPositions(map, 3), map);
});
