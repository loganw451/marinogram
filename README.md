# Marinogram

Marinogram is a privacy-focused Chrome Manifest V3 extension intended to add an independent favourite-account bar to Instagram. Milestone 1 provides only the extension scaffold; it does not add or modify any Instagram UI.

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

Placeholder icons are intentionally omitted: Chrome can load an unpacked extension without icon files, and avoiding them keeps this milestone minimal.
