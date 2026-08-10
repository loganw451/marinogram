import { describe, expect, it } from 'vitest';

import manifest from '../../public/manifest.json';

describe('extension manifest', () => {
  it('is a Manifest V3 extension with only the storage permission', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['storage']);
    expect(manifest).not.toHaveProperty('host_permissions');
  });

  it('loads only the built content script on Instagram', () => {
    expect(manifest.content_scripts).toEqual([
      {
        matches: ['https://www.instagram.com/*'],
        js: ['content.js'],
      },
    ]);
  });

  it('declares the sleeping-dormouse app icon at standard Chrome sizes', () => {
    expect(manifest.icons).toEqual({
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
      48: 'icons/icon-48.png',
      128: 'icons/icon-128.png',
    });
  });
});
