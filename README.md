# Chrome Extension Starter

A polished Manifest V3 starter template for Chrome extensions using TypeScript, React, and Vite.

## Included

- Popup UI built with React
- Options page with persisted settings
- Background service worker
- Content script that reacts to saved settings
- Typed Chrome storage helpers
- Vite build pipeline that outputs a loadable `dist/` folder

## Getting started

```bash
npm install
npm run build
```

For active development:

```bash
npm run dev
```

That runs Vite in watch mode and rebuilds the extension bundle into `dist/`.

## Load in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select the `dist/` folder

## Project structure

- `popup.html` and `src/popup/*` for the action popup
- `options.html` and `src/options/*` for the options page
- `src/background.ts` for the MV3 service worker
- `src/content.ts` for page injection logic
- `src/shared/storage.ts` for typed settings access
- `public/manifest.json` for the extension manifest

## Notes

- The build emits stable filenames for the background and content entries so the manifest can reference them directly.
- The starter uses `chrome.storage.sync`, which is appropriate for lightweight settings.
- The content script currently injects a small badge on matching pages so you have a visible end-to-end example to replace.