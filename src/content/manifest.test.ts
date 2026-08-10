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
});
