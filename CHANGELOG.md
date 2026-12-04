# AutoScroll Reader — Changelog

All notable changes to this extension are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning is [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Reader View and read-aloud from the page context menu.** Right-clicking any page now
  offers "Open in Reader View" and "Open in Reader View and read aloud", next to the
  existing PDF viewer entry. The second one starts narration on the sentence crossing the
  reading guide, so it continues from the saved position or the anchored paragraph rather
  than the first word. A one-shot storage flag carries the intent, so a later manual open
  stays silent; if the browser's autoplay policy suppresses the automatic start, the
  Reader says to press 🔊 Oku (or `L`) instead of failing quietly.

### Changed
- **Popup is now tabbed.** The 288px popup stacked ten control blocks into ~920px, so every
  open meant scrolling past the controls you wanted (and past Start/Stop). It is now four
  tabs — Scroll, Line, Reader, Stats — with the header and the Start/Stop button pinned
  outside the scroll area. Each tab fits under 540px at 288px wide, so the popup never
  scrolls; the 7-day history collapsed behind a `<summary>` so Stats stays short too.
  Tabs are a real `tablist`: one Tab stop, arrow/Home/End navigation, `aria-selected`.
- Missing utility classes from the hand-written CSS subset (`.text-2xl`, `.w-16`, `.border`,
  `.bg-teal-600`, `.grid-cols-4`, …) were added — the reading counter, the minute input, the
  Reader View button and the 7-day bars previously rendered unstyled.


### Added
- **Okuma sayacı**: popup'ta canlı geçen süre (saniye başı tazelenir) ve sayfa üstünde ⏱ rozeti
- **Süre limiti**: 15/30/60 dk hızlı butonları veya serbest dakika girişi (maks. 600 dk); süre dolunca otomatik durur, sayfada bildirim gösterir

### Added
- **Read along from the line you are looking at.** Pressing Oku (or `L`) starts at the
  sentence crossing the reading guide instead of the first word, so it works for all three
  ways of arriving: a saved position from yesterday, a text selection on the source page, or
  plain scrolling. The source anchor is now taken from the selection first, then a
  `#:~:text` URL fragment, and only then the paragraph in the middle of the screen — and it
  is scoped to the article root, because looking at the whole document matched the site menu
  on semazen.net, which the Reader does not render.
- **Read aloud in the Reader View.** A toolbar button (or `L`) reads the article with the
  browser's `speechSynthesis`, sentence by sentence — so a long article is never one huge
  utterance — and `K` pauses/resumes. The spoken sentence is highlighted and the spoken word
  is marked through the CSS Custom Highlight API, so the DOM is never mutated. The voice
  picker is filled from the real catalogue after `voiceschanged` (the list is empty on first
  read) and marks cloud voices with ☁. Nothing is spoken before the article is loaded, and
  leaving the page stops playback.
- **Reader View replaces Reading Mode.** Instead of injecting `!important` CSS into site DOMs
  (which broke layouts and hid real content), the article is now extracted into blocks
  (headings, paragraphs, lists, quotes, code, images) and rendered on our own page:
  42em column, 19px serif type, 7:1 contrast, and images are never resized. The popup button
  and `Ctrl+Shift+R` both go through it. If extraction fails, the page says so and the source
  tab is left untouched.
- **Resume where you left off.** Long articles can be finished across sessions: the
  reading position is saved to `chrome.storage.local` (debounced, plus on tab hide/unload)
  and restored the next time the page opens, with a toast showing the percentage and a
  "Başa dön" button to start over. Saved keys are `origin + pathname`, so query strings and
  anchors never reach storage. A green marker on the progress bar shows the saved point
  before you start.
- **Reading history in the popup.** The popup now shows a "Last 7 Days" section with
  per-day reading time and word counts. The section stays hidden until data exists.
  Reading stats are still capped at the most recent seven days in storage.
- **Continuous integration.** A GitHub Actions workflow runs typecheck, unit tests and
  the production build on every push and pull request to `main`.

### Changed
- The content script was split into focused modules (`settings-store`, `scroll-controller`,
  `reading-stats`, `density-analyzer`, `overlay`). `content.ts` is now a thin entry point
  that wires the modules together instead of a single 841-line file.
- `reading-mode.ts` (the CSS-injection overlay) was removed after measurement showed it hid
  real content and upscaled images on live sites. `archive/reading-mode.ts` keeps the history.
- **Scroll speed is adjustable in 0.1 increments.** The popup slider and the `+`/`-` hotkeys
  (page and PDF viewer) now step by 0.1 instead of 1. Bounds and step come from a single
  source (`SPEED_MIN`/`SPEED_MAX`/`SPEED_STEP`) and every value is snapped to one decimal,
  so half-finished steps never leak float noise into storage or the UI. Previously stored
  whole-number speeds keep working.

### Fixed
- **Switching the voice restarted the article.** Changing the voice mid-playback rebuilt the
  player from sentence 0. Both the pace and voice now go through `switchTo()`, which restarts
  at the sentence being read. Two races made this fragile and are fixed too:
  `speechSynthesis.cancel()` is asynchronous, so the restart waits a tick (otherwise the
  pending cancel killed the fresh utterance), and a generation counter ignores
  `onEnd`/`onError` from the cancelled utterance. Measured in Edge with two Turkish voices:
  started on "Emel", switched to "Ahmet", playback continued on the same sentence.
- **Changing the pace or voice restarted the article from the beginning.** Both handlers
  destroyed the player and rebuilt it from sentence 0. Playback now resumes from the
  sentence being read (`switchTo`), and `stop()` drops the player so a fresh start really
  begins at the first sentence — the stale player could still fire `onEnd` behind its back.
- **Read-aloud stuttered on short fragments.** The splitter treated "Dr." / initials as
  sentences, so playback produced one-word utterances with a fixed delay each (measured:
  the same text ran at 85 words/min fragmented vs 130 words/min as one sentence, with the
  rate unchanged). Fragments shorter than four words are glued to the next sentence, and a
  sentence over 320 characters is cut on clause punctuation or a word boundary.
- **Read-aloud was ten times too slow at low scroll speeds.** The speech rate was derived
  from the scroll speed (`scrollSpeed / 5`), so at speed 0.1 it asked for a 0.02x rate and
  Chrome clamped it to a crawl — "Biiiiiliiiim". Speech pace is now its own setting
  (`SPEECH_RATE_MIN/MAX`, default 1), adjustable with the `1×` button, `[`/`]`, remembered
  across reloads. Measured: the same sentence takes 7.7s at 0.5x and 4.0s at 2x, and it no
  longer depends on the scroll speed at all.
- **Reader's focus line ignored where the text actually was.** The guide was pinned to a
  viewport percentage (`top: 50%`), so with 32px line boxes it landed between lines or cut
  through them depending on scroll — measured off by 7-13px, and it did not follow the text
  while scrolling. Reader now measures the real line boxes (`Range.getClientRects()`), snaps
  the guide to the nearest line centre and re-snaps on every scroll frame, font/image load
  and resize. Re-measured: 0-1px off at positions 10/30/50 and while auto-scrolling.
- **Cloud sync quota errors.** Every slider tick wrote to `chrome.storage.sync`, so dragging
  the speed slider produced ~100 writes at once and tripped Chrome's
  `MAX_WRITE_OPERATIONS_PER_MINUTE` limit. Writes are now coalesced behind a 2s debounce
  (measured: 120 slider changes → 1 write), skipped when the payload is unchanged, flushed
  on popup close, and runtime state (`isScrolling`) never leaves the device.
- **Reading Mode damaged live sites.** Measured on four pages: on semazen.net it changed no
  type at all while shrinking images (232→200px); on medium.com nothing changed but the
  background; on birgun.net it hid 179 words of real content (its `[class*='ad' i]` selector
  matched 114 elements, including `type-card-section-lead` and `hover-headline`) and doubled
  images (131→262px) while leaving article text at `rgb(26,26,26)` on a `#111827` background
  (1.02:1 contrast). The whole overlay approach is gone; see Reader View above.

## [1.0.0] - 2026-10-26

### Added
- Auto-scroll with a configurable focus line (color, thickness, opacity, position).
- Scroll direction (up/down) and speed control (0–10, plus `+`/`-` hotkeys).
- Auto-pause while the reader scrolls manually; resumes shortly after.
- Progress bar showing how far through the page the reader is.
- Reading mode that strips clutter and re-centres long-form content, with a layout
  fallback when the page collapses.
- Per-site setting overrides, persisted across tabs and reloads.
- Auto-start on page load.
- Smart Speed, adjusting rate to on-screen text density.
- Reading statistics (time, words, sessions) for the current day.
- Internal PDF viewer.
- Keyboard shortcuts: `Ctrl+Shift+S` (toggle scrolling), `Ctrl+Shift+R` (reading mode).

### Fixed
- Content script and background worker are bundled as single IIFE files. An earlier
  ESM bundle failed to load as a classic content script, so nothing ran in the browser.
- Popup state could be overwritten by cloud sync; the sync listener now only reacts to
  the settings key.
