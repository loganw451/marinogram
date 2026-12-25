const shadowRoots = new WeakMap<Element, ShadowRoot>();

/**
 * Attaches a closed shadow root, so Instagram's own scripts cannot read the
 * favourites through `host.shadowRoot`. Only extension code can look it up.
 */
export function attachPrivateShadow(host: HTMLElement): ShadowRoot {
  const shadow = host.attachShadow({ mode: 'closed' });
  shadowRoots.set(host, shadow);
  return shadow;
}

/** Returns undefined for hosts that this content script did not create. */
export function shadowRootOf(
  host: Element | null | undefined,
): ShadowRoot | undefined {
  return host === null || host === undefined ? undefined : shadowRoots.get(host);
}

/**
 * Clears hosts left by an earlier instance, e.g. before an extension reload.
 * Call only once, at startup: rendering must leave unknown hosts alone, because
 * two live instances removing each other's hosts would loop forever.
 */
export function removeStaleHosts(document: Document): void {
  for (const host of document.querySelectorAll('[data-marinogram-owned]')) {
    if (!shadowRoots.has(host)) host.remove();
  }
}
