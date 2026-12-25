# Marinogram

Marinogram is a privacy-focused Chrome Manifest V3 extension that adds an independent favourite-account bar to Instagram, plus a star on posts and profiles for adding or removing accounts.

## Use

- **Open the bar:** right-click Instagram's **Home** button, or focus it and press the context-menu key or Shift+F10.
- **Close it:** right-click Home again, click elsewhere on the page, or press Escape.
- **Get the browser's own menu on Home:** Shift+right-click.

## Requirements

- Node.js 20.19+ or 22.12+
- npm

## Install and check

```sh
npm install
npm run type-check
npm run lint
npm test
npm run build
```

The unpacked extension is written to `dist/`.

## Load in Chrome

1. Build the extension with `npm run build`.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked** and choose this project's `dist/` directory.
5. Confirm that Marinogram appears in the extensions list, then visit `https://www.instagram.com/`.

The extension currently requests only Chrome's `storage` permission. This will hold favourite-account data locally in later milestones. It does not request access to cookies, browsing history, messages, Instagram network traffic, or private APIs. The Instagram URL pattern in the manifest only controls where the inert content script is loaded.

The extension icons are derived from `sleeping_dormouse.png`, with transparent padding at Chrome's standard icon sizes.
