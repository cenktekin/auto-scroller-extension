# AutoScroll Reader (Chrome Extension)

[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-%E2%98%95%EF%B8%8F-orange)](https://buymeacoffee.com/cenktekin)

AutoScroll Reader adds smooth auto-scrolling with a subtle focus line for comfortable reading on the web and inside the built-in PDF viewer page of this extension.

## Highlights

- Smooth, time-based auto-scroll with sub-pixel accumulation (works at very low speeds)
- Scroll direction: up or down
- Auto-pause: temporarily pauses when you manually scroll, resumes after 1.5s
- **Reader View**: extracts the article and opens it on a clean page of our own — 42em
  column, larger serif type, 7:1 contrast, images kept at their natural size (`Ctrl+Shift+R`).
  If a page cannot be extracted, it says so and leaves the page untouched.
- **Read aloud**: in Reader View, `L` (or the 🔊 button) narrates the article sentence by
  sentence with the spoken sentence and word highlighted; `K` pauses and `[`/`]` (or the
  `1×` button) sets the pace — independent of the scroll speed. Uses the browser's own
  voices, so the list depends on what is installed in the OS.
- **Resume where you left off**: the reading position of a long article is restored the next
  time you open it (throttled saves, a green marker on the progress bar, "Başa dön" to reset)
- Customizable focus line: color, opacity, thickness, position (10%–90%)
- Scroll progress bar at the top of the page
- Speed feedback toast on +/- hotkey (0.1 increments)
- Smart Speed: adapts the scroll speed to the text density of the page
- Per-site settings: override speed, focus line and auto-start for one site only
- Auto-start on load, for the sites where you enable it
- **Tabbed popup**: Scroll / Line / Reader / Stats — every control is one click away and
  Start/Stop stays pinned at the bottom, so the popup itself never scrolls
- Reading stats: today's time, words and sessions, plus a collapsible last-7-days history in
  the popup
- Reading Mode: cleans up page layout for distraction-free reading
- Internal PDF Viewer powered by `pdfjs-dist`
- Settings persist via Chrome storage and sync across signed-in Chrome profiles

## Demos

<div align="left">

<p><strong>Reading Mode on Web Pages</strong></p>

<a href="./auto-scroll-reading.mp4">
  <img src="./auto-scroll-reading.gif" alt="Reading Mode demo GIF" width="520" />
</a>

<video src="./auto-scroll-reading.mp4" width="520" autoplay muted loop playsinline controls>
  <a href="./auto-scroll-reading.mp4">Watch the demo video</a>
</video>

<p><strong>PDF Auto-Scroll</strong></p>

<a href="./auto-scroll-pdf.mp4">
  <img src="./auto-scroll-pdf.gif" alt="PDF Auto-Scroll demo GIF" width="520" />
</a>

<video src="./auto-scroll-pdf.mp4" width="520" autoplay muted loop playsinline controls>
  <a href="./auto-scroll-pdf.mp4">Watch the demo video</a>
  (Your Markdown viewer may not support inline video playback.)
  
</video>

</div>

## Popup

Four tabs (Scroll / Line / Reader / Stats) keep the 288px popup inside Chrome's 600px limit:
nothing outside the active tab scrolls, and Start/Stop sits pinned at the bottom of every tab.
The 7-day history collapses behind a summary so the Stats tab stays short.

| Scroll | Line |
|---|---|
| <img src="./docs/popup/scroll.png" alt="Scroll tab: speed and direction" width="288" /> | <img src="./docs/popup/line.png" alt="Line tab: focus line thickness, opacity, position, colour" width="288" /> |

| Reader | Stats |
|---|---|
| <img src="./docs/popup/reader.png" alt="Reader tab: reading counter, PDF and Reader buttons, Smart Speed" width="288" /> | <img src="./docs/popup/stats.png" alt="Stats tab: site settings, today's reading, collapsed 7-day history" width="288" /> |

## Keyboard Shortcuts

- Web pages:
  - Toggle auto-scroll: Ctrl+Shift+S (Cmd+Shift+S on macOS)
  - Toggle Reading Mode: Ctrl+Shift+R (Cmd+Shift+R on macOS)
  - Speed: + / -
- Internal PDF Viewer (`pdf-viewer.html`):
  - Toggle auto-scroll: Space
  - Speed: + / -

Shortcuts ignore inputs/textareas/contenteditable to avoid interfering while typing.

## Open the PDF Viewer

- From the popup, click "Open PDF Viewer" to open `pdf-viewer.html`.
- You can then:
  - Open a local PDF using the file picker.
  - Or open a remote PDF by passing a `url` query param (http/https, data:, blob: allowed).

> Note: The viewer blocks restricted schemes (e.g., chrome://, chrome-extension://, Web Store) and will show a friendly message instead of failing.

## Install (Load Unpacked)

1. Build the extension:
   ```bash
   npm install
   npm run build
   ```
2. Open Chrome → `chrome://extensions`
3. Enable Developer Mode
4. Click "Load unpacked" and select the `dist/` folder

The built files are in `dist/`.

## Development

- Popup (React + Vite): `index.html`, `index.tsx`, `App.tsx`
- Content script: `content.ts` (entry point; logic lives in `settings-store.ts`,
  `scroll-controller.ts`, `reading-mode.ts`, `reading-stats.ts`, `density-analyzer.ts`,
  `overlay.ts`)
- Background service worker: `background.ts`
- Internal PDF viewer: `pdf-viewer.html`, `pdf-viewer.ts`
- Types/Helpers: `types.ts`, `utils.ts`, `errors.ts`, `hooks/`, `components/`

Build:
```bash
npm run typecheck   # tsc --noEmit
npm test            # node:test unit tests, no extra dependency
npm run build       # typecheck + vite build into dist/
```

`npm run build` fails on a type error.

## Permissions

- `storage` – persist settings
- `activeTab`, `scripting` – content script messaging/injection
- `contextMenus` – "Open with AutoScroll PDF Viewer", "Open in Reader View" and
  "Open in Reader View and read aloud" menu items
- Host access to all sites – the reader has to work on any article page you open

## Known Limitations

- Chrome’s own PDF viewer tab (and other restricted pages like `chrome://` or the Web Store) block injections. AutoScroll works on normal sites and the extension’s internal viewer.

## Support

If you find this extension useful, please consider supporting development:

- https://buymeacoffee.com/cenktekin ☕

## License

MIT
