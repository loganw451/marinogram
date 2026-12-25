// @vitest-environment jsdom

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { installBarToggle } from './bar-toggle';
import {
  ensureFavouritesBar,
  FAVOURITES_BAR_HOST_ID,
  isBarOpen,
  showBarNotice,
} from './favourites-bar';
import { shadowRootOf } from './shadow';

const PAGE = `
  <a id="logo" href="/"><svg aria-label="Instagram"></svg></a>
  <a id="home" href="/"><svg aria-label="Home"></svg></a>
  <main role="main"><button id="elsewhere">Post</button></main>`;

function contextMenu(selector: string, init: MouseEventInit = { button: 2 }): Event {
  const event = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    composed: true,
    ...init,
  });
  document.querySelector(selector)?.dispatchEvent(event);
  return event;
}

function pointerDown(target: Element | null | undefined, button = 0): void {
  target?.dispatchEvent(
    new MouseEvent('pointerdown', { bubbles: true, composed: true, button }),
  );
}

function host(): HTMLElement | null {
  return document.getElementById(FAVOURITES_BAR_HOST_ID);
}

describe('opening the bar from Home', () => {
  beforeAll(() => {
    installBarToggle(document);
  });

  beforeEach(() => {
    document.body.innerHTML = PAGE;
    ensureFavouritesBar({
      document,
      state: { version: 1, collapsed: false, favourites: [{ username: 'alice' }] },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is hidden until Home is right-clicked, then toggles', () => {
    expect(host()?.hidden).toBe(true);
    expect(shadowRootOf(host())?.querySelector('style')?.textContent).toContain(
      ':host([hidden]) { display: none; }',
    );

    expect(contextMenu('#home svg').defaultPrevented).toBe(true);
    expect(host()?.hidden).toBe(false);
    expect(
      shadowRootOf(host())?.activeElement?.getAttribute('aria-label'),
    ).toBe('Open @alice');

    pointerDown(document.querySelector('#home'), 2);
    contextMenu('#home svg');
    expect(host()?.hidden).toBe(true);
  });

  it('leaves the browser menu alone everywhere else', () => {
    expect(contextMenu('#elsewhere').defaultPrevented).toBe(false);
    expect(contextMenu('#logo svg').defaultPrevented).toBe(false);
    expect(
      contextMenu('#home', { button: 2, shiftKey: true }).defaultPrevented,
    ).toBe(false);
    expect(isBarOpen(document)).toBe(false);
  });

  it('opens from the keyboard and returns focus to Home on Escape', () => {
    contextMenu('#home', { button: 0, shiftKey: true });
    expect(isBarOpen(document)).toBe(true);
    host()?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }),
    );
    expect(isBarOpen(document)).toBe(false);
    expect(document.activeElement?.id).toBe('home');
  });

  it('closes on an outside click but not on a click inside', () => {
    contextMenu('#home');
    pointerDown(shadowRootOf(host())?.querySelector('.account'));
    expect(isBarOpen(document)).toBe(true);
    pointerDown(document.querySelector('#elsewhere'));
    expect(isBarOpen(document)).toBe(false);
  });

  it('stays open when the favourites change', () => {
    contextMenu('#home');
    ensureFavouritesBar({
      document,
      state: { version: 1, collapsed: false, favourites: [] },
    });
    expect(isBarOpen(document)).toBe(true);
  });

  it('opens beside Home and stays inside the window', () => {
    const home = document.querySelector('#home');
    const rect = vi.spyOn(home as Element, 'getBoundingClientRect');
    rect.mockReturnValue(new DOMRect(12, 113, 48, 56));
    contextMenu('#home');
    expect(host()?.style.left).toBe('68px');
    expect(host()?.style.top).toBe('113px');

    contextMenu('#home');
    rect.mockReturnValue(
      new DOMRect(window.innerWidth - 60, window.innerHeight - 50, 48, 48),
    );
    contextMenu('#home');
    expect(host()?.style.left).toBe(`${String(window.innerWidth - 232)}px`);
    expect(host()?.style.top).toBe(`${String(window.innerHeight - 360)}px`);
  });

  it('opens by itself only to report an error, without taking focus', () => {
    document.getElementById('elsewhere')?.focus();
    showBarNotice(document, '');
    expect(isBarOpen(document)).toBe(false);
    showBarNotice(document, 'You can store up to 500 favourites');
    expect(isBarOpen(document)).toBe(true);
    expect(document.activeElement?.id).toBe('elsewhere');
  });
});
