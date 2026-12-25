// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import fixture from './fixtures/instagram-main.html?raw';
import {
  ensureFavouritesBar,
  FAVOURITES_BAR_HOST_ID,
  OPEN_SETTINGS_EVENT,
} from './favourites-bar';
import type { FavouritesState } from '../favourites/types';
import { removeStaleHosts, shadowRootOf } from './shadow';

const STATE: FavouritesState = {
  version: 1,
  favourites: [
    { username: 'alice.smith' },
    { username: 'bob', avatarUrl: 'https://images.example/bob.jpg' },
    { username: 'carol' },
  ],
  collapsed: false,
};

function actions() {
  return {
    move: vi.fn(() => Promise.resolve()),
    remove: vi.fn(() => Promise.resolve()),
    add: vi.fn(() => Promise.resolve()),
    import: vi.fn(() => Promise.resolve()),
    export: vi.fn(() => Promise.resolve('{"version":1}')),
    setCollapsed: vi.fn(() => Promise.resolve()),
  };
}

describe('favourites bar', () => {
  beforeEach(() => {
    document.body.innerHTML = fixture;
  });

  it('inserts one fixed Shadow DOM host outside Instagram main content', () => {
    const first = ensureFavouritesBar({ document, state: STATE });
    const second = ensureFavouritesBar({ document, state: STATE });

    expect(first).toBe(second);
    expect(first?.parentElement).toBe(document.body);
    expect(document.querySelectorAll(`#${FAVOURITES_BAR_HOST_ID}`)).toHaveLength(1);
    expect(shadowRootOf(first)).toBeDefined();
    expect(shadowRootOf(first)?.querySelector('style')?.textContent).toContain(
      ':focus-visible',
    );
    expect(shadowRootOf(first)?.querySelector('style')?.textContent).toContain(
      'position: fixed',
    );
    expect(shadowRootOf(first)?.querySelector('style')?.textContent).toContain(
      'Canvas 94%, CanvasText 6%',
    );
    expect(shadowRootOf(first)?.querySelector('style')?.textContent).toContain(
      'border-left: 4px solid #e87500',
    );
  });

  it('renders stored order with avatars and initial fallbacks', () => {
    const shadow = shadowRootOf(ensureFavouritesBar({ document, state: STATE }));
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

  it('falls back to initials when a stored avatar fails to load', () => {
    const shadow = shadowRootOf(ensureFavouritesBar({ document, state: STATE }));
    const bob = shadow?.querySelector<HTMLButtonElement>('[data-username="bob"]');
    bob?.querySelector('img')?.dispatchEvent(new Event('error'));
    expect(bob?.querySelector('img')).toBeNull();
    expect(bob?.querySelector('.fallback')?.textContent).toBe('BO');
  });

  it('navigates to the selected account', () => {
    const navigate = vi.fn();
    const shadow = shadowRootOf(ensureFavouritesBar({ document, state: STATE, navigate }));
    shadow?.querySelector<HTMLButtonElement>('[data-username="bob"]')?.click();
    expect(navigate).toHaveBeenCalledWith('https://www.instagram.com/bob/');
  });

  it('supports collapse and settings controls', () => {
    const host = ensureFavouritesBar({ document, state: STATE });
    const shadow = shadowRootOf(host);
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
    const settings = shadow?.querySelector<HTMLButtonElement>(
      '[aria-label="Close favourites settings"]',
    );
    expect(settings?.getAttribute('aria-controls')).toBe(
      shadow?.querySelector('.management')?.id,
    );
    expect(settingsListener).toHaveBeenCalledOnce();
  });

  it('moves focus with arrow, Home, and End keys', () => {
    const shadow = shadowRootOf(ensureFavouritesBar({ document, state: STATE }));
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

  it('keeps one bar when Instagram replaces its main content', () => {
    const oldHost = ensureFavouritesBar({ document, state: STATE });
    document.querySelector('main')?.remove();
    document.body.insertAdjacentHTML(
      'beforeend',
      '<main role="main"><article>New route</article></main>',
    );

    const newHost = ensureFavouritesBar({ document, state: STATE });
    expect(oldHost?.isConnected).toBe(true);
    expect(newHost).toBe(oldHost);
    expect(document.querySelectorAll(`#${FAVOURITES_BAR_HOST_ID}`)).toHaveLength(1);
  });

  it('removes duplicate hosts without duplicating the bar', () => {
    const duplicate = document.createElement('div');
    duplicate.id = FAVOURITES_BAR_HOST_ID;
    duplicate.setAttribute('data-marinogram-owned', '');
    document.body.append(duplicate);
    removeStaleHosts(document);
    const host = ensureFavouritesBar({ document, state: STATE });
    expect(document.querySelectorAll(`#${FAVOURITES_BAR_HOST_ID}`)).toHaveLength(1);
    expect(host?.parentElement).toBe(document.body);
  });

  it('restores and persists collapsed state', () => {
    const barActions = actions();
    const host = ensureFavouritesBar({
      document,
      state: { ...STATE, collapsed: true },
      actions: barActions,
    });
    const list = shadowRootOf(host)?.querySelector<HTMLElement>('.accounts');
    const collapse = shadowRootOf(host)?.querySelector<HTMLButtonElement>(
      '[aria-label="Expand favourites"]',
    );
    expect(list?.hidden).toBe(true);
    expect(collapse?.getAttribute('aria-controls')).toBe(list?.id);
    collapse?.click();
    expect(barActions.setCollapsed).toHaveBeenCalledWith(false);
  });

  it('provides keyboard-accessible move and delete controls', () => {
    const barActions = actions();
    const shadow = shadowRootOf(ensureFavouritesBar({
      document,
      state: STATE,
      actions: barActions,
    }));
    shadow?.querySelector<HTMLButtonElement>(
      '[aria-label="Open favourites settings"]',
    )?.click();
    shadow?.querySelector<HTMLButtonElement>(
      '[aria-label="Move @alice.smith right"]',
    )?.click();
    shadow?.querySelector<HTMLButtonElement>(
      '[aria-label="Delete @bob"]',
    )?.click();

    expect(barActions.move).toHaveBeenCalledWith('alice.smith', 'bob');
    expect(barActions.remove).toHaveBeenCalledWith('bob');
  });

  it('supports drag-and-drop ordering', () => {
    const barActions = actions();
    const shadow = shadowRootOf(ensureFavouritesBar({
      document,
      state: STATE,
      actions: barActions,
    }));
    const target = shadow?.querySelector<HTMLButtonElement>(
      '[data-username="carol"]',
    );
    // Anything not dragged from the bar itself is ignored.
    target?.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    expect(barActions.move).not.toHaveBeenCalled();

    shadow
      ?.querySelector('[data-username="alice.smith"]')
      ?.dispatchEvent(new Event('dragstart', { bubbles: true }));
    target?.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    expect(barActions.move).toHaveBeenCalledWith('alice.smith', 'carol');
  });

  it('keeps settings, drafts, and focus across re-renders', () => {
    const render = (...usernames: string[]) =>
      shadowRootOf(
        ensureFavouritesBar({
          document,
          state: {
            ...STATE,
            favourites: usernames.map((username) => ({ username })),
          },
          actions: actions(),
        }),
      );
    const focus = (shadow: ShadowRoot | undefined, label: string) =>
      shadow?.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.focus();
    const focusedLabel = (shadow: ShadowRoot | undefined) =>
      shadow?.activeElement?.getAttribute('aria-label');

    let shadow = render('a', 'b', 'c');
    shadow
      ?.querySelector<HTMLButtonElement>('[aria-label="Open favourites settings"]')
      ?.click();
    const textarea = shadow?.querySelector('textarea');
    if (textarea) textarea.value = 'draft';
    const input = shadow?.querySelector('input');
    if (input) input.value = 'half_typed';

    focus(shadow, 'Move @c left');
    shadow = render('a', 'c', 'b');
    expect(shadow?.querySelector<HTMLElement>('.management')?.hidden).toBe(false);
    expect(
      shadow?.querySelector('.settings')?.getAttribute('aria-expanded'),
    ).toBe('true');
    expect(shadow?.querySelector('textarea')?.value).toBe('draft');
    expect(shadow?.querySelector('input')?.value).toBe('half_typed');
    expect(focusedLabel(shadow)).toBe('Move @c left');

    shadow = render('c', 'a', 'b');
    expect(focusedLabel(shadow)).toBe('Move @c right');

    focus(shadow, 'Delete @a');
    shadow = render('c', 'b');
    expect(shadow?.activeElement?.classList.contains('manage-row')).toBe(true);
    expect(shadow?.activeElement?.textContent).toContain('@b');

    focus(shadow, 'Add username');
    shadow = render('c', 'b', 'half_typed');
    expect(shadow?.querySelector('input')?.value).toBe('');
    expect(focusedLabel(shadow)).toBe('Add username');
  });

  it('does not take focus from the page when re-rendering', () => {
    document.body.insertAdjacentHTML('beforeend', '<input id="page-input">');
    ensureFavouritesBar({ document, state: STATE });
    document.getElementById('page-input')?.focus();
    ensureFavouritesBar({ document, state: { ...STATE, favourites: [] } });
    expect(document.activeElement?.id).toBe('page-input');
  });

  it('supports manual add, confirmed import, and export', async () => {
    const barActions = actions();
    const confirmImport = vi
      .fn<() => boolean>()
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const downloadExport = vi.fn();
    const shadow = shadowRootOf(ensureFavouritesBar({
      document,
      state: STATE,
      actions: barActions,
      confirmImport,
      downloadExport,
    }));
    shadow?.querySelector<HTMLButtonElement>(
      '[aria-label="Open favourites settings"]',
    )?.click();
    const input = shadow?.querySelector<HTMLInputElement>('input[name="username"]');
    const form = shadow?.querySelector<HTMLFormElement>('form');
    if (input !== undefined && input !== null) input.value = 'new_user';
    form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(barActions.add).toHaveBeenCalledWith('new_user');

    const textarea = shadow?.querySelector<HTMLTextAreaElement>('textarea');
    if (textarea !== undefined && textarea !== null) textarea.value = '{"version":1}';
    const importButton = shadow?.querySelector<HTMLButtonElement>(
      '[aria-label="Import favourites JSON"]',
    );
    importButton?.click();
    expect(barActions.import).not.toHaveBeenCalled();
    importButton?.click();
    expect(barActions.import).toHaveBeenCalledWith('{"version":1}');

    shadow?.querySelector<HTMLButtonElement>(
      '[aria-label="Export favourites JSON"]',
    )?.click();
    await vi.waitFor(() => {
      expect(textarea?.value).toBe('{"version":1}');
      expect(downloadExport).toHaveBeenCalledWith('{"version":1}');
    });
  });
});
