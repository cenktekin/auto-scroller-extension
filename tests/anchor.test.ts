import test from 'node:test';
import assert from 'node:assert/strict';
import { anchorFor } from '../article-extractor.ts';

interface FakeNode {
  textContent: string;
  top: number;
  height: number;
}

/**
 * Minimal Document stand-in: the extractor only queries text, selection, hash and
 * geometry, so the anchor precedence can be tested without a browser.
 */
function fakeDocument(options: {
  selection?: string;
  hash?: string;
  paragraphs?: FakeNode[];
}): Document {
  const paragraphs = options.paragraphs ?? [];
  const nodes = paragraphs.map((node) => ({
    textContent: node.textContent,
    getBoundingClientRect: () => ({
      top: node.top,
      bottom: node.top + node.height,
      height: node.height,
      left: 0,
      right: 0,
      width: 0,
      x: 0,
      y: node.top,
    }),
    closest: () => null,
    className: '',
    id: '',
  }));

  const scope = {
    querySelectorAll: (selector: string) => (selector.includes('p') ? nodes : []),
  };

  return {
    location: { hash: options.hash ?? '' },
    getSelection: () => ({ toString: () => options.selection ?? '' }),
    documentElement: { clientHeight: 900 },
    body: scope,
    querySelector: (selector: string) => (selector.includes('article') ? scope : null),
  } as unknown as Document;
}

test('anchorFor prefers the selection over everything else', () => {
  const doc = fakeDocument({
    selection: 'Mevlâna’yı Mevlâna Yapan Tebrizli Şems',
    hash: '#:~:text=Kimdi%20bu%20adam',
    paragraphs: [{ textContent: 'Bir paragraf metni burada duruyor ve yeterince uzun.', top: 400, height: 40 }],
  });
  assert.equal(anchorFor(doc, null), 'Mevlâna’yı Mevlâna Yapan Tebrizli Şems');
});

test('anchorFor reads the text fragment out of the hash', () => {
  const doc = fakeDocument({ hash: '#:~:text=Kimdi%20bu%20adam,-,sonraki' });
  assert.equal(anchorFor(doc, null), 'Kimdi bu adam');
});

test('anchorFor decodes plus signs in a text fragment', () => {
  const doc = fakeDocument({ hash: '#:~:text=adam%C4%B1n+ard%C4%B1ndan+bakakald%C4%B1lar.' });
  assert.equal(anchorFor(doc, null), 'adamın ardından bakakaldılar.');
});

test('anchorFor falls back to the paragraph at the middle of the screen', () => {
  const doc = fakeDocument({
    paragraphs: [
      { textContent: 'Üstteki paragraf metni burada duruyor ve yeterince uzun olmalı.', top: 40, height: 40 },
      { textContent: 'Ekranda ortada duran paragraf metni, okunan yer burası.', top: 430, height: 40 },
      { textContent: 'Alttaki paragraf metni burada duruyor ve yeterince uzun olmalı.', top: 800, height: 40 },
    ],
  });
  assert.equal(anchorFor(doc, null), 'Ekranda ortada duran paragraf metni, okunan yer burası.');
});

test('anchorFor ignores a hash that carries no text fragment', () => {
  const doc = fakeDocument({
    hash: '#bolum-2',
    paragraphs: [{ textContent: 'Ekranda duran paragraf metni burada ve yeterince uzun.', top: 430, height: 40 }],
  });
  assert.equal(anchorFor(doc, null), 'Ekranda duran paragraf metni burada ve yeterince uzun.');
});

test('anchorFor returns undefined for a page with nothing readable', () => {
  assert.equal(anchorFor(fakeDocument({}), null), undefined);
});
