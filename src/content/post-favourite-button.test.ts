// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FavouritesState } from '../favourites/types';
import fixture from './fixtures/instagram-post.html?raw';
import {
  ensurePostFavouriteButtons,
  POST_FAVOURITE_ATTRIBUTE,
} from './post-favourite-button';
import { shadowRootOf } from './shadow';

const EMPTY: FavouritesState = {
  version: 1,
  favourites: [],
  collapsed: false,
};

describe('post favourite button', () => {
  beforeEach(() => {
    document.body.innerHTML = fixture;
  });

  it('inserts one star immediately before the post Save control', () => {
    const onToggle = vi.fn(() => Promise.resolve(true));
    ensurePostFavouriteButtons({ document, state: EMPTY, onToggle });
    ensurePostFavouriteButtons({ document, state: EMPTY, onToggle });
    const host = document.querySelector<HTMLElement>(
      `[${POST_FAVOURITE_ATTRIBUTE}]`,
    );
    const saveControl = document.querySelector('[role="button"]');

    expect(document.querySelectorAll(`[${POST_FAVOURITE_ATTRIBUTE}]`)).toHaveLength(1);
    expect(host?.nextElementSibling).toBe(saveControl);
    expect(shadowRootOf(host)?.querySelector('button')?.getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('adds the post author with a reliably labelled avatar', async () => {
    const onToggle = vi.fn(() => Promise.resolve(true));
    ensurePostFavouriteButtons({ document, state: EMPTY, onToggle });
    shadowRootOf(
      document.querySelector(`[${POST_FAVOURITE_ATTRIBUTE}]`),
    )?.querySelector<HTMLButtonElement>('button')
      ?.click();

    await vi.waitFor(() => {
      expect(onToggle).toHaveBeenCalledWith(
        'excel.ai__india',
        false,
        'https://scontent.cdninstagram.com/excel.jpg',
      );
    });
  });

  it('reflects stored favourite state and removes through the same control', async () => {
    const state: FavouritesState = {
      ...EMPTY,
      favourites: [{ username: 'excel.ai__india' }],
    };
    const onToggle = vi.fn(() => Promise.resolve(false));
    ensurePostFavouriteButtons({ document, state, onToggle });
    const button = shadowRootOf(
      document.querySelector(`[${POST_FAVOURITE_ATTRIBUTE}]`),
    )?.querySelector<HTMLButtonElement>('button');
    expect(button?.textContent).toBe('★');
    button?.click();
    await vi.waitFor(() => {
      expect(onToggle).toHaveBeenCalledWith(
        'excel.ai__india',
        true,
        'https://scontent.cdninstagram.com/excel.jpg',
      );
    });
  });

  it('does not inject when the author or Save control cannot be identified', () => {
    document.querySelector('header a')?.removeAttribute('href');
    ensurePostFavouriteButtons({
      document,
      state: EMPTY,
      onToggle: vi.fn(() => Promise.resolve(true)),
    });
    expect(document.querySelector(`[${POST_FAVOURITE_ATTRIBUTE}]`)).toBeNull();
  });

  it('supports a single-post main layout without an article element', () => {
    document.querySelector('article')?.replaceWith(
      ...(Array.from(document.querySelector('article')?.childNodes ?? [])),
    );
    ensurePostFavouriteButtons({
      document,
      state: EMPTY,
      onToggle: vi.fn(() => Promise.resolve(true)),
    });
    expect(document.querySelector(`[${POST_FAVOURITE_ATTRIBUTE}]`)).not.toBeNull();
  });
});
