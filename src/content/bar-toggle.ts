import { isBarOpen, ownBarHost, setBarOpen } from './favourites-bar';
import { INSTAGRAM_SELECTORS } from './selectors';

const SECONDARY_BUTTON = 2;

/**
 * Keeps the bar out of the way until the user right-clicks Instagram's Home
 * link, or presses the context-menu key or Shift+F10 while it is focused.
 */
export function installBarToggle(document: Document): void {
  // Capturing at the document runs before Instagram's own handlers.
  document.addEventListener(
    'contextmenu',
    (event) => {
      const home = homeLink(event.target);
      // Shift+right-click keeps the browser's own menu reachable. The button is
      // checked because Shift+F10 also reports the Shift key as pressed.
      const wantsBrowserMenu = event.shiftKey && event.button === SECONDARY_BUTTON;
      if (home === null || wantsBrowserMenu) return;
      if (ownBarHost(document) === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      if (isBarOpen(document)) close(document);
      else setBarOpen(document, true, { focus: true });
    },
    true,
  );

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!isBarOpen(document)) return;
      const host = ownBarHost(document);
      if (host !== undefined && event.composedPath().includes(host)) return;
      // Leave a right-click on Home to the toggle, or it would reopen the bar.
      if (event.button === SECONDARY_BUTTON && homeLink(event.target) !== null) {
        return;
      }
      setBarOpen(document, false);
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !isBarOpen(document)) return;
      // Otherwise Instagram would also close an open post or dialog.
      event.preventDefault();
      event.stopPropagation();
      close(document);
    },
    true,
  );
}

function close(document: Document): void {
  const hadFocus = document.activeElement === ownBarHost(document);
  setBarOpen(document, false);
  if (hadFocus) {
    document.querySelector<HTMLElement>(INSTAGRAM_SELECTORS.homeLink)?.focus();
  }
}

function homeLink(target: EventTarget | null): Element | null {
  return target instanceof Element
    ? target.closest(INSTAGRAM_SELECTORS.homeLink)
    : null;
}
