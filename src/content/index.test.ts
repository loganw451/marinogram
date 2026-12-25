// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://www.instagram.com/alice/"}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FAVOURITES_STORAGE_KEY, MAX_FAVOURITES } from '../favourites/repository';
import { FAVOURITES_BAR_HOST_ID } from './favourites-bar';
import { PROFILE_BUTTON_HOST_ID } from './profile-favourite-button';

const PROFILE = '<main role="main"><header><h1>alice</h1></header></main>';

let stored: Record<string, unknown> = {};
let shadowRootOf: (host: Element | null) => ShadowRoot | undefined;

type StorageListener = (changes: Record<string, unknown>, area: string) => void;
let notifyChange: StorageListener = () => undefined;
let extensionGeneration = 0;
const observers = new Set<MutationObserver>();
const NativeMutationObserver = MutationObserver;

class TrackedMutationObserver extends NativeMutationObserver {
  constructor(callback: MutationCallback) {
    super(callback);
    observers.add(this);
  }
}

async function boot(state: unknown): Promise<void> {
  // Like an extension reload, this cuts earlier instances off from storage.
  extensionGeneration += 1;
  const generation = extensionGeneration;
  const whileCurrent = <T>(operation: () => T): Promise<T> =>
    generation === extensionGeneration
      ? Promise.resolve(operation())
      : Promise.reject(new Error('Extension context invalidated.'));
  stored = { [FAVOURITES_STORAGE_KEY]: state };
  vi.stubGlobal('MutationObserver', TrackedMutationObserver);
  vi.stubGlobal('chrome', {
    storage: {
      onChanged: {
        addListener: (listener: StorageListener) => {
          notifyChange = listener;
        },
      },
      local: {
        get: () => whileCurrent(() => structuredClone(stored)),
        set: (items: Record<string, unknown>) =>
          whileCurrent(() => {
            stored = structuredClone(items);
          }),
      },
    },
  });
  document.body.innerHTML = PROFILE;
  await startInstance();
}

async function startInstance(): Promise<void> {
  vi.resetModules();
  ({ shadowRootOf } = await import('./shadow'));
  await import('./index');
  await vi.waitFor(() => {
    expect(bar()).toBeDefined();
  });
}

function bar(): ShadowRoot | undefined {
  return ownShadow(FAVOURITES_BAR_HOST_ID);
}

function star(): HTMLButtonElement | null | undefined {
  return ownShadow(PROFILE_BUTTON_HOST_ID)?.querySelector('button');
}

function ownShadow(id: string): ShadowRoot | undefined {
  return Array.from(document.querySelectorAll(`#${id}`))
    .map((host) => shadowRootOf(host))
    .find((shadow) => shadow !== undefined);
}

function stateWith(count: number) {
  return {
    version: 1,
    collapsed: false,
    favourites: Array.from({ length: count }, (_, index) => ({
      username: `user${String(index)}`,
    })),
  };
}

describe('content script', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    for (const observer of observers) observer.disconnect();
    observers.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('explains the limit and leaves the star off when the list is full', async () => {
    const full = stateWith(MAX_FAVOURITES);
    await boot(full);
    star()?.click();
    await vi.waitFor(() => {
      expect(bar()?.querySelector('.notice')?.textContent).toContain('up to 500');
    });
    expect(star()?.getAttribute('aria-pressed')).toBe('false');
    expect(star()?.disabled).toBe(false);
    expect(stored[FAVOURITES_STORAGE_KEY]).toEqual(full);
  });

  it('still shows a list that an earlier version stored over the limit', async () => {
    await boot(stateWith(MAX_FAVOURITES + 1));
    expect(bar()?.querySelectorAll('button.account')).toHaveLength(
      MAX_FAVOURITES + 1,
    );
  });

  it('offers recovery without touching unreadable state, then restores the bar', async () => {
    const unreadable = { version: 99, favourites: ['keep me'] };
    await boot(unreadable);
    expect(bar()?.textContent).toContain('Favourites could not be read');
    expect(stored[FAVOURITES_STORAGE_KEY]).toEqual(unreadable);

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const transfer = bar()?.querySelector('textarea');
    if (transfer) transfer.value = JSON.stringify(stateWith(2));
    bar()
      ?.querySelector<HTMLButtonElement>('[aria-label="Import favourites JSON"]')
      ?.click();
    await vi.waitFor(() => {
      expect(bar()?.querySelectorAll('button.account')).toHaveLength(2);
    });
    expect(stored[FAVOURITES_STORAGE_KEY]).toEqual(stateWith(2));
  });

  it('updates the profile star when the account is changed from the bar', async () => {
    await boot({
      ...stateWith(0),
      favourites: [{ username: 'alice' }, { username: 'bob' }],
    });
    expect(star()?.getAttribute('aria-pressed')).toBe('true');
    bar()?.querySelector<HTMLButtonElement>('[aria-label="Delete @alice"]')?.click();
    await vi.waitFor(() => {
      expect(star()?.getAttribute('aria-pressed')).toBe('false');
    });
    star()?.click();
    await vi.waitFor(() => {
      expect(star()?.getAttribute('aria-pressed')).toBe('true');
    });
    expect(bar()?.querySelector('[data-username="alice"]')).not.toBeNull();
  });

  it('shows changes made in another tab without writing', async () => {
    await boot(stateWith(1));
    const changed = { ...stateWith(0), favourites: [{ username: 'alice' }] };
    stored = { [FAVOURITES_STORAGE_KEY]: changed };
    notifyChange({ [FAVOURITES_STORAGE_KEY]: {} }, 'local');
    await vi.waitFor(() => {
      expect(star()?.getAttribute('aria-pressed')).toBe('true');
    });
    expect(bar()?.querySelectorAll('button.account')).toHaveLength(1);
    expect(stored[FAVOURITES_STORAGE_KEY]).toEqual(changed);
  });

  it('settles when two live instances share the page', async () => {
    await boot(stateWith(1));
    await startInstance();
    let mutations = 0;
    await new Promise((resolve) => setTimeout(resolve, 20));
    const observer = new MutationObserver((records) => {
      mutations += records.length;
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    observer.disconnect();
    expect(mutations).toBe(0);
    expect(bar()?.querySelectorAll('button.account')).toHaveLength(1);
  });

  it('exposes no favourites to page scripts through the DOM', async () => {
    await boot(stateWith(2));
    const host = document.getElementById(FAVOURITES_BAR_HOST_ID);
    expect(bar()?.textContent).toContain('user0');
    expect(document.documentElement.outerHTML).not.toContain('user0');
    expect(host?.shadowRoot).toBeNull();
    expect(document.getElementById(PROFILE_BUTTON_HOST_ID)?.shadowRoot).toBeNull();
  });
});
