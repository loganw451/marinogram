// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BrowserNavigationAdapter, type NavigationEvent } from './navigation';

async function flushMutations(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('BrowserNavigationAdapter hardening', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
  });

  it('ignores unrelated DOM churn but reports relevant container changes', async () => {
    const events: NavigationEvent[] = [];
    const adapter = new BrowserNavigationAdapter(window, document);
    adapter.subscribe((event) => events.push(event));
    adapter.start();

    document.body.append(document.createElement('div'));
    await flushMutations();
    expect(events.map(({ source }) => source)).toEqual(['initial']);

    const main = document.createElement('main');
    main.setAttribute('role', 'main');
    document.body.append(main);
    await flushMutations();
    expect(events.map(({ source }) => source)).toEqual(['initial', 'dom']);
    adapter.stop();
  });

  it('does not leak observers or history wrappers across restarts', async () => {
    const listener = vi.fn();
    const adapter = new BrowserNavigationAdapter(window, document);
    const unsubscribe = adapter.subscribe(listener);
    adapter.start();
    adapter.stop();
    adapter.start();
    listener.mockClear();

    window.history.pushState(null, '', '/alice/');
    expect(listener).toHaveBeenCalledTimes(1);
    adapter.stop();
    document.body.append(document.createElement('main'));
    await flushMutations();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('cancels a queued DOM notification when stopped', async () => {
    const listener = vi.fn();
    const adapter = new BrowserNavigationAdapter(window, document);
    adapter.subscribe(listener);
    adapter.start();
    listener.mockClear();
    document.body.append(document.createElement('main'));
    adapter.stop();
    await flushMutations();
    expect(listener).not.toHaveBeenCalled();
  });
});
