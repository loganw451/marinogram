import {
  classifyInstagramUrl,
  type PageContext,
} from './page-context';
import { INSTAGRAM_SELECTORS } from './selectors';

export type NavigationSource =
  | 'initial'
  | 'pushState'
  | 'replaceState'
  | 'popstate'
  | 'dom';

export interface NavigationEvent {
  source: NavigationSource;
  url: string;
  context: PageContext;
}

export type NavigationListener = (event: NavigationEvent) => void;

export interface NavigationAdapter {
  subscribe(listener: NavigationListener): () => void;
  start(): void;
  stop(): void;
}

export class BrowserNavigationAdapter implements NavigationAdapter {
  readonly #window: Window;
  readonly #document: Document;
  readonly #listeners = new Set<NavigationListener>();
  #observer: MutationObserver | undefined;
  #started = false;
  #domCheckScheduled = false;
  #lastUrl = '';
  #generation = 0;
  #originalPushState: History['pushState'] | undefined;
  #originalReplaceState: History['replaceState'] | undefined;

  constructor(targetWindow: Window = window, targetDocument: Document = document) {
    this.#window = targetWindow;
    this.#document = targetDocument;
  }

  subscribe(listener: NavigationListener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  start(): void {
    if (this.#started) return;
    this.#started = true;
    this.#generation += 1;
    this.#lastUrl = this.#window.location.href;
    this.#patchHistory();
    this.#window.addEventListener('popstate', this.#handlePopState);

    const root = this.#document.documentElement;
    if (root !== null) {
      const observer = new MutationObserver((records) => {
        if (
          this.#window.location.href !== this.#lastUrl ||
          records.some(isRelevantMutation)
        ) {
          this.#scheduleDomCheck();
        }
      });
      observer.observe(root, { childList: true, subtree: true });
      this.#observer = observer;
    }

    this.#emit('initial');
  }

  stop(): void {
    if (!this.#started) return;
    this.#started = false;
    this.#generation += 1;
    this.#domCheckScheduled = false;
    this.#window.removeEventListener('popstate', this.#handlePopState);
    this.#observer?.disconnect();
    this.#observer = undefined;

    if (this.#originalPushState !== undefined) {
      this.#window.history.pushState = this.#originalPushState;
    }
    if (this.#originalReplaceState !== undefined) {
      this.#window.history.replaceState = this.#originalReplaceState;
    }
    this.#originalPushState = undefined;
    this.#originalReplaceState = undefined;
  }

  #patchHistory(): void {
    const history = this.#window.history;
    this.#originalPushState = history.pushState.bind(history);
    this.#originalReplaceState = history.replaceState.bind(history);

    history.pushState = (...args) => {
      this.#originalPushState?.apply(history, args);
      this.#recordNavigation('pushState');
    };
    history.replaceState = (...args) => {
      this.#originalReplaceState?.apply(history, args);
      this.#recordNavigation('replaceState');
    };
  }

  readonly #handlePopState = (): void => {
    this.#recordNavigation('popstate');
  };

  #scheduleDomCheck(): void {
    if (this.#domCheckScheduled) return;
    this.#domCheckScheduled = true;
    const generation = this.#generation;
    this.#window.queueMicrotask(() => {
      if (generation !== this.#generation) return;
      this.#domCheckScheduled = false;
      if (this.#started) {
        this.#recordNavigation('dom');
      }
    });
  }

  #recordNavigation(source: NavigationSource): void {
    this.#lastUrl = this.#window.location.href;
    this.#emit(source);
  }

  #emit(source: NavigationSource): void {
    const url = this.#window.location.href;
    const event: NavigationEvent = {
      source,
      url,
      context: classifyInstagramUrl(url),
    };
    for (const listener of this.#listeners) listener(event);
  }
}

function isRelevantMutation(record: MutationRecord): boolean {
  return (
    Array.from(record.addedNodes).some((node) =>
      containsSelector(node, INSTAGRAM_SELECTORS.navigationContainers),
    ) ||
    Array.from(record.removedNodes).some((node) =>
      containsSelector(node, '[data-marinogram-owned]'),
    )
  );
}

function containsSelector(node: Node, selector: string): boolean {
  return (
    node instanceof Element &&
    (node.matches(selector) || node.querySelector(selector) !== null)
  );
}
