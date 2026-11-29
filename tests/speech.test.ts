import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSentences, splitSentences } from '../speech-text.ts';
import { SpeechQueue } from '../speech-queue.ts';
import { clampSpeechRate, formatSpeechRate } from '../utils.ts';
import { SPEECH_RATE_DEFAULT, SPEECH_RATE_MAX, SPEECH_RATE_MIN } from '../types.ts';
import type { ArticleBlock } from '../types.ts';

const paragraph = (text: string): ArticleBlock => ({ kind: 'paragraph', text });

test('splitSentences cuts on sentence punctuation', () => {
  const parts = splitSentences(paragraph('Bilimler Köyü uzun bir cümledir. İkinci cümle de uzundur! Üçüncü cümle burada?'));
  assert.deepEqual(parts.map((p) => p.text), [
    'Bilimler Köyü uzun bir cümledir.',
    'İkinci cümle de uzundur!',
    'Üçüncü cümle burada?',
  ]);
});

test('splitSentences keeps offsets that point back into the block', () => {
  const source = 'Bilimler Köyü uzun bir cümledir. İkinci cümle de uzundur.';
  for (const part of splitSentences(paragraph(source))) {
    assert.equal(source.slice(part.start, part.end), part.text);
  }
});

test('splitSentences glues a short fragment to the next sentence', () => {
  // "Dr." alone costs a fixed per-utterance delay and sounds like a stutter.
  const parts = splitSentences(paragraph('Dr. Mehmet ÖNDER burada konuştu. Ardından herkes dağıldı.'));
  assert.equal(parts.length, 2);
  assert.equal(parts[0].text, 'Dr. Mehmet ÖNDER burada konuştu.');
});

test('splitSentences never merges past the character cap', () => {
  const long = `${'kelime '.repeat(80)}.`;
  const parts = splitSentences(paragraph(long));
  assert.ok(parts.every((p) => p.text.length <= 330), parts.map((p) => p.text.length).join(','));
});

test('splitSentences handles a single sentence without punctuation', () => {
  assert.deepEqual(splitSentences(paragraph('Noktasız bir cümle')).map((p) => p.text), ['Noktasız bir cümle']);
});

test('splitSentences ignores empty and whitespace-only blocks', () => {
  assert.deepEqual(splitSentences(paragraph('')), []);
  assert.deepEqual(splitSentences(paragraph('   ')), []);
});

test('splitSentences keeps decimal numbers in one piece', () => {
  const parts = splitSentences(paragraph('Fiyat 12.500 lira olarak açıklandı. Sonra devam edildi.'));
  assert.equal(parts.length, 2);
  assert.equal(parts[0].text, 'Fiyat 12.500 lira olarak açıklandı.');
});

test('buildSentences walks blocks in order and skips images', () => {
  const blocks: ArticleBlock[] = [
    { kind: 'heading', text: 'Başlık' },
    { kind: 'image', src: 'https://x/a.png' },
    paragraph('Bilimler Köyü uzun bir cümledir. İkinci cümle de uzundur.'),
  ];
  const sentences = buildSentences(blocks);
  assert.deepEqual(sentences.map((s) => s.text), ['Başlık', 'Bilimler Köyü uzun bir cümledir.', 'İkinci cümle de uzundur.']);
  assert.deepEqual(sentences.map((s) => s.blockIndex), [0, 2, 2]);
});

test('SpeechQueue walks forward and reports exhaustion once', () => {
  const queue = new SpeechQueue(['a', 'b']);
  assert.deepEqual(queue.next(), { text: 'a', index: 0 });
  assert.deepEqual(queue.next(), { text: 'b', index: 1 });
  assert.equal(queue.next(), undefined);
  assert.equal(queue.next(), undefined);
});

test('SpeechQueue seek clamps to the list bounds', () => {
  const queue = new SpeechQueue(['a', 'b', 'c']);
  queue.seek(99);
  assert.equal(queue.next(), undefined);
  queue.seek(-5);
  assert.deepEqual(queue.next(), { text: 'a', index: 0 });
  queue.seek(2);
  assert.deepEqual(queue.next(), { text: 'c', index: 2 });
});

test('SpeechQueue reset starts over', () => {
  const queue = new SpeechQueue(['a', 'b']);
  queue.next();
  queue.reset();
  assert.equal(queue.current, 0);
  assert.deepEqual(queue.next(), { text: 'a', index: 0 });
});

test('speech rate is independent of the scroll speed', () => {
  // Regression: the rate used to be scrollSpeed / 5, so speed 0.1 read at 0.02x.
  assert.equal(clampSpeechRate(0.1), SPEECH_RATE_MIN);
  assert.equal(clampSpeechRate(5), 5 > SPEECH_RATE_MAX ? SPEECH_RATE_MAX : 5);
  assert.equal(clampSpeechRate(SPEECH_RATE_DEFAULT), 1);
});

test('clampSpeechRate bounds and rejects garbage', () => {
  assert.equal(clampSpeechRate(-2), SPEECH_RATE_MIN);
  assert.equal(clampSpeechRate(99), SPEECH_RATE_MAX);
  assert.equal(clampSpeechRate(NaN), SPEECH_RATE_DEFAULT);
  assert.equal(clampSpeechRate(Infinity), SPEECH_RATE_DEFAULT);
  assert.equal(clampSpeechRate(1.234), 1.23);
});

test('formatSpeechRate drops trailing zeros but keeps needed decimals', () => {
  assert.equal(formatSpeechRate(1), '1');
  assert.equal(formatSpeechRate(1.75), '1.75');
  assert.equal(formatSpeechRate(1.1), '1.1');
  assert.equal(formatSpeechRate(0.1), '0.5');
});
