// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import fixture from './fixtures/instagram-main.html?raw';
import {
  ensureFavouritesBar,
  FAVOURITES_BAR_HOST_ID,
  OPEN_SETTINGS_EVENT,
} from './favourites-bar';
import type { FavouritesState } from '../favourites/types';

const STATE: FavouritesState = {
  version: 1,
  favourites: [
    { username: 'alice.smith' },
    { username: 'bob', avatarUrl: 'https://images.example/bob.jpg' },
    { username: 'carol' },
  ],
};

describe('favourites bar', () => {
  beforeEach(() => {
    document.body.innerHTML = fixture;
  });

  it('inserts one Shadow DOM host at the top of main content', () => {
    const first = ensureFavouritesBar({ document, state: STATE });
    const second = ensureFavouritesBar({ document, state: STATE });
    const main = document.querySelector('main');

    expect(first).toBe(second);
    expect(main?.firstElementChild).toBe(first);
    expect(document.querySelectorAll(`#${FAVOURITES_BAR_HOST_ID}`)).toHaveLength(1);
    expect(first?.shadowRoot).not.toBeNull();
    expect(first?.shadowRoot?.querySelector('style')?.textContent).toContain(
      ':focus-visible',
    );
  });

  it('renders stored order with avatars and initial fallbacks', () => {
    const shadow = ensureFavouritesBar({ document, state: STATE })?.shadowRoot;
    const items = Array.from(shadow?.querySelectorAll<HTMLButtonElement>('.account') ?? []);

    expect(items.map((item) => item.dataset.username)).toEqual([
      'alice.smith',
      'bob',
      'carol',
    ]);
    expect(items[0]?.querySelector('.fallback')?.textContent).toBe('AS');
    expect(items[1]?.querySelector('img')?.src).toBe(
      'https://images.example/bob.jpg',
    );
  });

  it('navigates to the selected account', () => {
    const navigate = vi.fn();
    const shadow = ensureFavouritesBar({ document, state: STATE, navigate })?.shadowRoot;
    shadow?.querySelector<HTMLButtonElement>('[data-username="bob"]')?.click();
    expect(navigate).toHaveBeenCalledWith('https://www.instagram.com/bob/');
  });

  it('supports collapse and settings controls', () => {
    const host = ensureFavouritesBar({ document, state: STATE });
    const shadow = host?.shadowRoot;
    const collapse = shadow?.querySelector<HTMLButtonElement>(
      '[aria-label="Collapse favourites"]',
    );
    const list = shadow?.querySelector<HTMLElement>('.accounts');
    const settingsListener = vi.fn();
    host?.addEventListener(OPEN_SETTINGS_EVENT, settingsListener);

    collapse?.click();
    expect(list?.hidden).toBe(true);
    expect(collapse?.getAttribute('aria-expanded')).toBe('false');
    shadow?.querySelector<HTMLButtonElement>(
      '[aria-label="Open favourites settings"]',
    )?.click();
    expect(settingsListener).toHaveBeenCalledOnce();
  });

  it('moves focus with arrow, Home, and End keys', () => {
    const shadow = ensureFavouritesBar({ document, state: STATE })?.shadowRoot;
    const items = Array.from(shadow?.querySelectorAll<HTMLButtonElement>('.account') ?? []);
    items[0]?.focus();
    items[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(shadow?.activeElement).toBe(items[1]);
    items[1]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(shadow?.activeElement).toBe(items[2]);
    items[2]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(shadow?.activeElement).toBe(items[0]);
  });

  it('does nothing when Instagram main content is absent', () => {
    document.body.innerHTML = '<header>Loading</header>';
    expect(ensureFavouritesBar({ document, state: STATE })).toBeNull();
  });

  it('recreates one bar when Instagram replaces its main content', () => {
    const oldHost = ensureFavouritesBar({ document, state: STATE });
    document.querySelector('main')?.remove();
    document.body.insertAdjacentHTML(
      'beforeend',
      '<main role="main"><article>New route</article></main>',
    );

    const newHost = ensureFavouritesBar({ document, state: STATE });
    expect(oldHost?.isConnected).toBe(false);
    expect(newHost).not.toBe(oldHost);
    expect(document.querySelectorAll(`#${FAVOURITES_BAR_HOST_ID}`)).toHaveLength(1);
  });
});
