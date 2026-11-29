import test from 'node:test';
import assert from 'node:assert/strict';
import { isInjectableUrl, hostFromUrl, resolveSettings, clampSpeed, formatSpeed, formatClock, clampReadingLimit } from '../utils.ts';
import { DEFAULT_SETTINGS, SPEED_MAX, SPEED_MIN, type ReaderSettings } from '../types.ts';

test('isInjectableUrl accepts http(s) pages', () => {
  assert.equal(isInjectableUrl('https://tr.wikipedia.org/wiki/Okuma'), true);
  assert.equal(isInjectableUrl('http://example.com/article'), true);
});

test('isInjectableUrl rejects restricted schemes and the web store', () => {
  assert.equal(isInjectableUrl('chrome://extensions'), false);
  assert.equal(isInjectableUrl('edge://settings'), false);
  assert.equal(isInjectableUrl('about:blank'), false);
  assert.equal(isInjectableUrl('chrome-extension://abc/index.html'), false);
  assert.equal(isInjectableUrl('https://chromewebstore.google.com/detail/x'), false);
  assert.equal(isInjectableUrl('file:///C:/tmp/a.html'), false);
});

test('isInjectableUrl is safe on empty and malformed input', () => {
  assert.equal(isInjectableUrl(undefined), false);
  assert.equal(isInjectableUrl(''), false);
  assert.equal(isInjectableUrl('not a url'), false);
});

test('hostFromUrl returns the hostname for http(s) only', () => {
  assert.equal(hostFromUrl('https://tr.wikipedia.org/wiki/X'), 'tr.wikipedia.org');
  assert.equal(hostFromUrl('https://github.com:8443/a/b'), 'github.com');
  assert.equal(hostFromUrl('chrome://extensions'), null);
  assert.equal(hostFromUrl('chrome-extension://abc/index.html'), null);
  assert.equal(hostFromUrl(undefined), null);
  assert.equal(hostFromUrl('nope'), null);
});

test('resolveSettings lets the per-site override win', () => {
  const base: ReaderSettings = { ...DEFAULT_SETTINGS, scrollSpeed: 3 };
  const merged = resolveSettings(base, { scrollSpeed: 8, autoStartOnLoad: true });

  assert.equal(merged.scrollSpeed, 8);
  assert.equal(merged.autoStartOnLoad, true);
  assert.equal(merged.lineColor, base.lineColor);
  assert.equal(base.scrollSpeed, 3);
});

test('resolveSettings always returns a new object', () => {
  const base: ReaderSettings = { ...DEFAULT_SETTINGS };
  const copy = resolveSettings(base);
  assert.notEqual(copy, base);
  assert.deepEqual(copy, base);
});

test('clampSpeed snaps to one decimal and stays in range', () => {
  assert.equal(clampSpeed(5.05), 5.1);
  assert.equal(clampSpeed(5.049), 5);
  assert.equal(clampSpeed(-3), SPEED_MIN);
  assert.equal(clampSpeed(12), SPEED_MAX);
  assert.equal(clampSpeed(NaN), DEFAULT_SETTINGS.scrollSpeed);
  assert.equal(clampSpeed(Infinity), DEFAULT_SETTINGS.scrollSpeed);
});

test('clampSpeed survives repeated 0.1 stepping', () => {
  let speed = 0;
  for (let i = 0; i < 10; i++) speed = clampSpeed(speed + 0.1);
  assert.equal(speed, 1);
});

test('formatSpeed keeps decimals only when needed', () => {
  assert.equal(formatSpeed(5), '5');
  assert.equal(formatSpeed(5.1), '5.1');
  assert.equal(formatSpeed(5.04), '5');
});

test('resolveSettings normalizes a legacy or out-of-range stored speed', () => {
  const base: ReaderSettings = { ...DEFAULT_SETTINGS, scrollSpeed: 3 };
  assert.equal(resolveSettings(base).scrollSpeed, 3);
  assert.equal(resolveSettings({ ...base, scrollSpeed: 7.34 }).scrollSpeed, 7.3);
  assert.equal(resolveSettings(base, { scrollSpeed: 99 }).scrollSpeed, SPEED_MAX);
});

test('formatClock renders mm:ss under an hour and h:mm:ss above', () => {
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(65), '01:05');
  assert.equal(formatClock(3599), '59:59');
  assert.equal(formatClock(3750), '1:02:30');
  assert.equal(formatClock(7225), '2:00:25');
});

test('formatClock is safe on bad input and clamps negative values', () => {
  assert.equal(formatClock(NaN), '00:00');
  assert.equal(formatClock(-5), '00:00');
  assert.equal(formatClock(59.9), '00:59');
});

test('clampReadingLimit bounds the popup input to whole minutes, 0..600', () => {
  assert.equal(clampReadingLimit(0), 0);
  assert.equal(clampReadingLimit(-3), 0);
  assert.equal(clampReadingLimit(0.4), 0);
  assert.equal(clampReadingLimit(30.6), 31);
  assert.equal(clampReadingLimit(NaN), 0);
  assert.equal(clampReadingLimit(Infinity), 600);
  assert.equal(clampReadingLimit(99999), 600);
  assert.equal(clampReadingLimit(60), 60);
});
