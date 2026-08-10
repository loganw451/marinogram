import type { FavouriteAccount, FavouritesState } from '../favourites/types';
import { INSTAGRAM_SELECTORS } from './selectors';

export const FAVOURITES_BAR_HOST_ID = 'marinogram-favourites-bar';
export const OPEN_SETTINGS_EVENT = 'marinogram:open-settings';

export interface FavouritesBarOptions {
  document: Document;
  state: FavouritesState;
  navigate?: (url: string) => void;
}

export function ensureFavouritesBar({
  document,
  state,
  navigate = (url) => window.location.assign(url),
}: FavouritesBarOptions): HTMLElement | null {
  const existing = document.getElementById(FAVOURITES_BAR_HOST_ID);
  if (existing !== null) {
    const signature = stateSignature(state);
    if (existing.dataset.stateSignature !== signature) {
      const shadow = existing.shadowRoot;
      if (shadow !== null) {
        shadow.replaceChildren();
        renderBar(shadow, state, navigate);
        existing.dataset.stateSignature = signature;
      }
    }
    return existing;
  }

  const main = document.querySelector(INSTAGRAM_SELECTORS.mainContent);
  if (main === null) return null;

  const host = document.createElement('div');
  host.id = FAVOURITES_BAR_HOST_ID;
  host.setAttribute('data-marinogram-owned', '');
  const shadow = host.attachShadow({ mode: 'open' });
  renderBar(shadow, state, navigate);
  host.dataset.stateSignature = stateSignature(state);
  main.prepend(host);
  return host;
}

function renderBar(
  shadow: ShadowRoot,
  state: FavouritesState,
  navigate: (url: string) => void,
): void {
  const style = document.createElement('style');
  style.textContent = CSS;

  const bar = element('section', 'bar');
  bar.setAttribute('aria-label', 'Favourite Instagram accounts');

  const header = element('div', 'header');
  const title = element('strong', 'title');
  title.textContent = 'Favourites';

  const controls = element('div', 'controls');
  const collapse = button('Collapse favourites', 'control');
  collapse.textContent = '−';
  collapse.setAttribute('aria-expanded', 'true');
  const settings = button('Open favourites settings', 'control');
  settings.textContent = '⚙';
  controls.append(collapse, settings);
  header.append(title, controls);

  const list = element('div', 'accounts');
  for (const account of state.favourites) {
    list.append(createAccountItem(account, navigate));
  }

  collapse.addEventListener('click', () => {
    const collapsed = !list.hidden;
    list.hidden = collapsed;
    collapse.setAttribute('aria-expanded', String(!collapsed));
    collapse.setAttribute(
      'aria-label',
      collapsed ? 'Expand favourites' : 'Collapse favourites',
    );
    collapse.textContent = collapsed ? '+' : '−';
  });
  settings.addEventListener('click', () => {
    shadow.host.dispatchEvent(
      new CustomEvent(OPEN_SETTINGS_EVENT, { bubbles: true, composed: true }),
    );
  });
  list.addEventListener('keydown', handleAccountKeydown);

  bar.append(header, list);
  shadow.append(style, bar);
}

function createAccountItem(
  account: FavouriteAccount,
  navigate: (url: string) => void,
): HTMLButtonElement {
  const item = button(`Open @${account.username}`, 'account');
  item.dataset.username = account.username;

  if (account.avatarUrl === undefined) {
    const fallback = element('span', 'avatar fallback');
    fallback.setAttribute('aria-hidden', 'true');
    fallback.textContent = initials(account.username);
    item.append(fallback);
  } else {
    const avatar = document.createElement('img');
    avatar.className = 'avatar';
    avatar.src = account.avatarUrl;
    avatar.alt = '';
    avatar.referrerPolicy = 'no-referrer';
    item.append(avatar);
  }

  const label = element('span', 'username');
  label.textContent = account.username;
  item.append(label);
  item.addEventListener('click', () => {
    navigate(`https://www.instagram.com/${account.username}/`);
  });
  return item;
}

function handleAccountKeydown(event: KeyboardEvent): void {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const container = event.currentTarget;
  if (!(container instanceof HTMLElement)) return;
  const accounts = Array.from(
    container.querySelectorAll<HTMLButtonElement>('button.account'),
  );
  const current = accounts.indexOf(event.target as HTMLButtonElement);
  if (current < 0 || accounts.length === 0) return;

  let next = current;
  if (event.key === 'ArrowLeft') next = (current - 1 + accounts.length) % accounts.length;
  if (event.key === 'ArrowRight') next = (current + 1) % accounts.length;
  if (event.key === 'Home') next = 0;
  if (event.key === 'End') next = accounts.length - 1;
  event.preventDefault();
  accounts[next]?.focus();
}

function initials(username: string): string {
  const parts = username.split(/[._]+/).filter(Boolean);
  if (parts.length > 1) {
    return parts
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase();
  }
  return username.slice(0, 2).toUpperCase();
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function button(label: string, className: string): HTMLButtonElement {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = className;
  node.setAttribute('aria-label', label);
  return node;
}

const CSS = `
  :host { display: block; color-scheme: light dark; font: 14px/1.3 system-ui, sans-serif; }
  * { box-sizing: border-box; }
  .bar { background: Canvas; border-bottom: 1px solid color-mix(in srgb, CanvasText 18%, transparent); color: CanvasText; padding: 8px 12px; }
  .header { align-items: center; display: flex; justify-content: space-between; margin-bottom: 6px; }
  .title { font-size: 13px; }
  .controls { display: flex; gap: 4px; }
  button { background: transparent; border: 0; color: inherit; cursor: pointer; font: inherit; }
  button:focus-visible { outline: 3px solid #0095f6; outline-offset: 2px; }
  .control { border-radius: 6px; font-size: 18px; height: 30px; width: 30px; }
  .accounts { display: flex; gap: 12px; overflow-x: auto; padding: 4px 2px 8px; }
  .account { align-items: center; border-radius: 8px; display: flex; flex: 0 0 auto; flex-direction: column; gap: 4px; min-width: 64px; padding: 4px; }
  .avatar { border-radius: 50%; height: 48px; object-fit: cover; width: 48px; }
  .fallback { align-items: center; background: #737373; color: white; display: flex; font-weight: 700; justify-content: center; }
  .username { max-width: 88px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  [hidden] { display: none !important; }
`;

function stateSignature(state: FavouritesState): string {
  return JSON.stringify(state.favourites);
}
