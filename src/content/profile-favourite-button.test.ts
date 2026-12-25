// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import fixture from './fixtures/instagram-profile.html?raw';
import {
  ensureProfileFavouriteButton,
  extractProfileMetadata,
  PROFILE_BUTTON_HOST_ID,
} from './profile-favourite-button';
import { removeStaleHosts, shadowRootOf } from './shadow';

describe('profile favourite button', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = fixture;
  });

  it('inserts one extension-owned star in the profile header', () => {
    const onToggle = vi.fn(() => Promise.resolve(true));
    const first = ensureProfileFavouriteButton({
      document,
      username: 'alice',
      profileUrl: 'https://www.instagram.com/alice/',
      isFavourite: false,
      onToggle,
    });
    const second = ensureProfileFavouriteButton({
      document,
      username: 'alice',
      profileUrl: 'https://www.instagram.com/alice/',
      isFavourite: false,
      onToggle,
    });

    expect(first).toBe(second);
    expect(document.querySelector('main header')?.lastElementChild).toBe(first);
    expect(document.querySelectorAll(`#${PROFILE_BUTTON_HOST_ID}`)).toHaveLength(1);
    const button = shadowRootOf(first)?.querySelector('button');
    expect(button?.getAttribute('aria-pressed')).toBe('false');
    expect(button?.getAttribute('aria-label')).toBe('Add @alice to favourites');
  });

  it('reflects favourite state and toggles through its callback', async () => {
    const onToggle = vi.fn(() => Promise.resolve(false));
    const host = ensureProfileFavouriteButton({
      document,
      username: 'alice',
      profileUrl: 'https://www.instagram.com/alice/',
      isFavourite: true,
      onToggle,
    });
    const button = shadowRootOf(host)?.querySelector<HTMLButtonElement>('button');
    expect(button?.textContent).toBe('★');

    button?.click();
    await vi.waitFor(() => {
      expect(onToggle).toHaveBeenCalledWith(true, {
        displayName: 'Alice Example',
        avatarUrl: 'https://scontent.cdninstagram.com/alice.jpg',
      });
      expect(button?.getAttribute('aria-pressed')).toBe('false');
    });
  });

  it('uses URL and username when optional metadata is absent', async () => {
    document.querySelectorAll('meta').forEach((meta) => meta.remove());
    const onToggle = vi.fn(() => Promise.resolve(true));
    const host = ensureProfileFavouriteButton({
      document,
      username: 'alice',
      profileUrl: 'https://www.instagram.com/alice/',
      isFavourite: false,
      onToggle,
    });
    shadowRootOf(host)?.querySelector<HTMLButtonElement>('button')?.click();

    await vi.waitFor(() => {
      expect(onToggle).toHaveBeenCalledWith(false, {});
    });
  });

  it('uses a reliably labelled profile-header avatar when metadata is absent', () => {
    document.querySelectorAll('meta').forEach((meta) => meta.remove());
    const image = document.createElement('img');
    image.alt = "alice's profile picture";
    image.src = 'https://scontent.cdninstagram.com/header-alice.jpg';
    document.querySelector('header')?.prepend(image);

    expect(
      extractProfileMetadata(
        document,
        'alice',
        'https://www.instagram.com/alice/',
      ),
    ).toEqual({
      avatarUrl: 'https://scontent.cdninstagram.com/header-alice.jpg',
    });
  });

  it('ignores a profile-header image labelled for another account', () => {
    document.querySelectorAll('meta').forEach((meta) => meta.remove());
    const image = document.createElement('img');
    image.alt = "bob's profile picture";
    image.src = 'https://scontent.cdninstagram.com/header-bob.jpg';
    document.querySelector('header')?.prepend(image);
    expect(
      extractProfileMetadata(
        document,
        'alice',
        'https://www.instagram.com/alice/',
      ),
    ).toEqual({});
  });

  it('rejects stale Open Graph metadata from a previous SPA route', () => {
    expect(
      extractProfileMetadata(
        document,
        'bob',
        'https://www.instagram.com/bob/',
      ),
    ).toEqual({});
  });

  it('recreates one button after Instagram replaces the profile header', () => {
    const options = {
      document,
      username: 'alice',
      profileUrl: 'https://www.instagram.com/alice/',
      isFavourite: false,
      onToggle: vi.fn(() => Promise.resolve(true)),
    };
    const oldHost = ensureProfileFavouriteButton(options);
    document.querySelector('header')?.remove();
    document.querySelector('main')?.insertAdjacentHTML(
      'afterbegin',
      '<header><h1>alice</h1><section aria-label="Profile actions"></section></header>',
    );

    const newHost = ensureProfileFavouriteButton(options);
    expect(oldHost?.isConnected).toBe(false);
    expect(newHost).not.toBe(oldHost);
    expect(document.querySelectorAll(`#${PROFILE_BUTTON_HOST_ID}`)).toHaveLength(1);
  });

  it('removes duplicate button hosts outside the current profile header', () => {
    const duplicate = document.createElement('span');
    duplicate.id = PROFILE_BUTTON_HOST_ID;
    duplicate.setAttribute('data-marinogram-owned', '');
    document.body.append(duplicate);
    removeStaleHosts(document);
    const host = ensureProfileFavouriteButton({
      document,
      username: 'alice',
      profileUrl: 'https://www.instagram.com/alice/',
      isFavourite: false,
      onToggle: vi.fn(() => Promise.resolve(true)),
    });
    expect(document.querySelectorAll(`#${PROFILE_BUTTON_HOST_ID}`)).toHaveLength(1);
    expect(document.querySelector('header')?.contains(host ?? null)).toBe(true);
  });

  it('does not insert on a fixture without a profile header', () => {
    document.body.innerHTML = '<main role="main"><article>Explore</article></main>';
    expect(
      ensureProfileFavouriteButton({
        document,
        username: 'alice',
        profileUrl: 'https://www.instagram.com/alice/',
        isFavourite: false,
        onToggle: vi.fn(() => Promise.resolve(true)),
      }),
    ).toBeNull();
  });
});
