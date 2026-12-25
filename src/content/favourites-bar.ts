import type { FavouriteAccount, FavouritesState } from '../favourites/types';
import { INSTAGRAM_SELECTORS } from './selectors';
import { attachPrivateShadow, shadowRootOf } from './shadow';

export const FAVOURITES_BAR_HOST_ID = 'marinogram-favourites-bar';
export const OPEN_SETTINGS_EVENT = 'marinogram:open-settings';

// Kept out of the DOM, where Instagram's scripts could read the favourites.
const renderedSignatures = new WeakMap<HTMLElement, string>();
const RECOVERY_SIGNATURE = 'recovery';

export interface FavouritesBarOptions {
  document: Document;
  state: FavouritesState;
  navigate?: (url: string) => void;
  actions?: FavouritesBarActions;
  confirmImport?: () => boolean;
  downloadExport?: (json: string) => void;
}

export interface FavouritesBarActions {
  reorder(fromIndex: number, toIndex: number): Promise<void>;
  remove(username: string): Promise<void>;
  add(username: string): Promise<void>;
  import(serialisedState: string): Promise<void>;
  export(): Promise<string>;
  setCollapsed(collapsed: boolean): Promise<void>;
}

export function ensureFavouritesBar({
  document,
  state,
  navigate = (url) => window.location.assign(url),
  actions,
  confirmImport = () => window.confirm('Replace your current favourites?'),
  downloadExport = (json) => downloadJson(document, json),
}: FavouritesBarOptions): HTMLElement | null {
  const main = document.querySelector(INSTAGRAM_SELECTORS.mainContent);
  if (main === null) return null;

  const { host, shadow } = ensureHost(document);
  const signature = JSON.stringify([state.favourites, state.collapsed]);
  if (renderedSignatures.get(host) !== signature) {
    shadow.replaceChildren();
    renderBar(
      shadow,
      state,
      navigate,
      actions,
      confirmImport,
      downloadExport,
    );
    renderedSignatures.set(host, signature);
  }
  return host;
}

export interface RecoveryBarOptions {
  document: Document;
  actions: RecoveryBarActions;
  confirmImport?: () => boolean;
  downloadExport?: (json: string) => void;
}

export interface RecoveryBarActions {
  exportRaw(): Promise<string>;
  import(serialisedState: string): Promise<void>;
}

/** Shown instead of the bar when stored favourites cannot be read. */
export function ensureRecoveryBar({
  document,
  actions,
  confirmImport = () =>
    window.confirm('Replace the unreadable favourites with this import?'),
  downloadExport = (json) => downloadJson(document, json),
}: RecoveryBarOptions): HTMLElement | null {
  if (document.querySelector(INSTAGRAM_SELECTORS.mainContent) === null) {
    return null;
  }
  const { host, shadow } = ensureHost(document);
  if (renderedSignatures.get(host) === RECOVERY_SIGNATURE) return host;

  const style = document.createElement('style');
  style.textContent = CSS;
  const bar = element('section', 'bar');
  bar.setAttribute('aria-label', 'Recover favourites');
  const title = element('strong', 'title');
  title.textContent = 'Favourites could not be read';
  const explanation = element('p', 'explanation');
  explanation.textContent =
    'Your stored data has not been changed. Export a copy, then import a valid favourites file to replace it.';
  const error = element('p', 'error');
  error.setAttribute('role', 'alert');
  bar.append(
    title,
    explanation,
    ...createTransferControls(
      {
        import: (serialisedState) => actions.import(serialisedState),
        export: () => actions.exportRaw(),
      },
      confirmImport,
      downloadExport,
      error,
    ),
    error,
  );
  shadow.replaceChildren(style, bar);
  renderedSignatures.set(host, RECOVERY_SIGNATURE);
  return host;
}

/** Shows a message in the bar itself, visible even with settings closed. */
export function showBarNotice(document: Document, message: string): void {
  for (const host of document.querySelectorAll(`#${FAVOURITES_BAR_HOST_ID}`)) {
    const notice = shadowRootOf(host)?.querySelector('.notice');
    if (notice !== null && notice !== undefined) notice.textContent = message;
  }
}

function ensureHost(document: Document): {
  host: HTMLElement;
  shadow: ShadowRoot;
} {
  let current: { host: HTMLElement; shadow: ShadowRoot } | undefined;
  for (const host of document.querySelectorAll<HTMLElement>(
    `#${FAVOURITES_BAR_HOST_ID}`,
  )) {
    const shadow = shadowRootOf(host);
    if (shadow === undefined) continue;
    if (current === undefined) current = { host, shadow };
    else host.remove();
  }
  if (current === undefined) {
    const host = document.createElement('div');
    host.id = FAVOURITES_BAR_HOST_ID;
    host.setAttribute('data-marinogram-owned', '');
    current = { host, shadow: attachPrivateShadow(host) };
    document.body.append(host);
  }
  setSidebarOffset(current.host, document);
  return current;
}

function renderBar(
  shadow: ShadowRoot,
  state: FavouritesState,
  navigate: (url: string) => void,
  actions: FavouritesBarActions | undefined,
  confirmImport: () => boolean,
  downloadExport: (json: string) => void,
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
  collapse.textContent = state.collapsed ? '+' : '−';
  collapse.setAttribute('aria-expanded', String(!state.collapsed));
  collapse.setAttribute(
    'aria-label',
    state.collapsed ? 'Expand favourites' : 'Collapse favourites',
  );
  const settings = button('Open favourites settings', 'control');
  settings.textContent = '⚙';
  controls.append(collapse, settings);
  header.append(title, controls);

  const list = element('div', 'accounts');
  list.id = 'marinogram-account-list';
  list.hidden = state.collapsed;
  state.favourites.forEach((account, index) => {
    list.append(createAccountItem(account, index, navigate, actions));
  });

  const management = createManagementPanel(
    state,
    actions,
    confirmImport,
    downloadExport,
  );
  management.hidden = true;
  collapse.setAttribute('aria-controls', list.id);
  settings.setAttribute('aria-controls', management.id);

  collapse.addEventListener('click', () => {
    const collapsed = !list.hidden;
    list.hidden = collapsed;
    collapse.setAttribute('aria-expanded', String(!collapsed));
    collapse.setAttribute(
      'aria-label',
      collapsed ? 'Expand favourites' : 'Collapse favourites',
    );
    collapse.textContent = collapsed ? '+' : '−';
    if (actions !== undefined) {
      const error = management.querySelector<HTMLElement>('[role="alert"]');
      if (error !== null) run(actions.setCollapsed(collapsed), error);
    }
  });
  settings.addEventListener('click', () => {
    management.hidden = !management.hidden;
    settings.setAttribute('aria-expanded', String(!management.hidden));
    settings.setAttribute(
      'aria-label',
      management.hidden ? 'Open favourites settings' : 'Close favourites settings',
    );
    shadow.host.dispatchEvent(
      new CustomEvent(OPEN_SETTINGS_EVENT, { bubbles: true, composed: true }),
    );
  });
  settings.setAttribute('aria-expanded', 'false');
  list.addEventListener('keydown', handleAccountKeydown);

  const notice = element('p', 'notice');
  notice.setAttribute('role', 'alert');

  bar.append(header, notice, list, management);
  shadow.append(style, bar);
}

function createManagementPanel(
  state: FavouritesState,
  actions: FavouritesBarActions | undefined,
  confirmImport: () => boolean,
  downloadExport: (json: string) => void,
): HTMLElement {
  const panel = element('section', 'management');
  panel.id = 'marinogram-management';
  panel.setAttribute('aria-label', 'Manage favourites');
  const error = element('p', 'error');
  error.setAttribute('role', 'alert');

  const rows = element('ol', 'manage-list');
  state.favourites.forEach((account, index) => {
    const row = element('li', 'manage-row');
    const name = element('span', 'manage-name');
    name.textContent = `@${account.username}`;
    const moveLeft = button(`Move @${account.username} left`, 'small-action');
    moveLeft.textContent = '←';
    moveLeft.disabled = index === 0 || actions === undefined;
    const moveRight = button(`Move @${account.username} right`, 'small-action');
    moveRight.textContent = '→';
    moveRight.disabled = index === state.favourites.length - 1 || actions === undefined;
    const remove = button(`Delete @${account.username}`, 'small-action danger');
    remove.textContent = 'Delete';
    remove.disabled = actions === undefined;
    moveLeft.addEventListener('click', () => {
      if (actions !== undefined) run(actions.reorder(index, index - 1), error);
    });
    moveRight.addEventListener('click', () => {
      if (actions !== undefined) run(actions.reorder(index, index + 1), error);
    });
    remove.addEventListener('click', () => {
      if (actions !== undefined) run(actions.remove(account.username), error);
    });
    row.append(name, moveLeft, moveRight, remove);
    rows.append(row);
  });

  const addForm = element('form', 'add-form');
  const addLabel = element('label', 'field-label');
  addLabel.textContent = 'Add username';
  const addInput = document.createElement('input');
  addInput.name = 'username';
  addInput.required = true;
  addInput.autocomplete = 'off';
  addInput.pattern = '[A-Za-z0-9._]{1,30}';
  const addButton = button('Add username to favourites', 'primary-action');
  addButton.textContent = 'Add';
  addButton.disabled = actions === undefined;
  addLabel.append(addInput);
  addForm.append(addLabel, addButton);
  addForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (actions !== undefined && addForm.reportValidity()) {
      run(actions.add(addInput.value), error);
    }
  });

  const transfer = createTransferControls(
    actions,
    confirmImport,
    downloadExport,
    error,
  );
  panel.append(rows, addForm, ...transfer, error);
  return panel;
}

function createTransferControls(
  actions: Pick<FavouritesBarActions, 'import' | 'export'> | undefined,
  confirmImport: () => boolean,
  downloadExport: (json: string) => void,
  error: HTMLElement,
): HTMLElement[] {
  const transferLabel = element('label', 'field-label');
  transferLabel.textContent = 'Favourites JSON';
  const transfer = document.createElement('textarea');
  transfer.rows = 6;
  transferLabel.append(transfer);
  const transferControls = element('div', 'transfer-controls');
  const importButton = button('Import favourites JSON', 'primary-action');
  importButton.textContent = 'Import';
  importButton.disabled = actions === undefined;
  const exportButton = button('Export favourites JSON', 'primary-action');
  exportButton.textContent = 'Export';
  exportButton.disabled = actions === undefined;
  importButton.addEventListener('click', () => {
    if (actions !== undefined && confirmImport()) {
      run(actions.import(transfer.value), error);
    }
  });
  exportButton.addEventListener('click', () => {
    if (actions !== undefined) {
      run(
        actions.export().then((json) => {
          transfer.value = json;
          downloadExport(json);
          error.textContent = 'Favourites exported.';
        }),
        error,
      );
    }
  });
  transferControls.append(importButton, exportButton);
  return [transferLabel, transferControls];
}

function downloadJson(document: Document, json: string): void {
  const view = document.defaultView;
  if (view === null) return;
  const url = view.URL.createObjectURL(
    new view.Blob([json], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'marinogram-favourites.json';
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  view.setTimeout(() => view.URL.revokeObjectURL(url), 0);
}

function setSidebarOffset(host: HTMLElement, document: Document): void {
  const view = document.defaultView;
  if (view === null) return;
  let navigationRight = view.innerWidth >= 900 ? 68 : 0;
  const navigations = document.querySelectorAll<HTMLElement>(
    INSTAGRAM_SELECTORS.primaryNavigation,
  );
  for (const navigation of navigations) {
    const rect = navigation.getBoundingClientRect();
    if (
      rect.left <= 16 &&
      rect.right > 0 &&
      rect.height >= view.innerHeight * 0.5
    ) {
      navigationRight = Math.max(navigationRight, rect.right);
    }
  }
  host.style.setProperty('--marinogram-left', `${String(navigationRight + 12)}px`);
}

function createAccountItem(
  account: FavouriteAccount,
  index: number,
  navigate: (url: string) => void,
  actions: FavouritesBarActions | undefined,
): HTMLButtonElement {
  const item = button(`Open @${account.username}`, 'account');
  item.dataset.username = account.username;
  item.draggable = actions !== undefined;
  item.addEventListener('dragstart', (event) => {
    event.dataTransfer?.setData('text/plain', String(index));
  });
  item.addEventListener('dragover', (event) => {
    if (actions !== undefined) event.preventDefault();
  });
  item.addEventListener('drop', (event) => {
    event.preventDefault();
    const fromIndex = Number(event.dataTransfer?.getData('text/plain'));
    if (
      actions !== undefined &&
      Number.isInteger(fromIndex) &&
      fromIndex !== index
    ) {
      void actions.reorder(fromIndex, index);
    }
  });

  if (account.avatarUrl === undefined) {
    item.append(createAvatarFallback(account.username));
  } else {
    const avatar = document.createElement('img');
    avatar.className = 'avatar';
    avatar.src = account.avatarUrl;
    avatar.alt = '';
    avatar.referrerPolicy = 'no-referrer';
    avatar.addEventListener(
      'error',
      () => {
        avatar.replaceWith(createAvatarFallback(account.username));
      },
      { once: true },
    );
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

function createAvatarFallback(username: string): HTMLSpanElement {
  const fallback = element('span', 'avatar fallback');
  fallback.setAttribute('aria-hidden', 'true');
  fallback.textContent = initials(username);
  return fallback;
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

function run(operation: Promise<unknown>, error: HTMLElement): void {
  error.textContent = '';
  void operation.catch((reason: unknown) => {
    error.textContent = reason instanceof Error ? reason.message : 'Operation failed';
  });
}

const CSS = `
  :host { color-scheme: light dark; display: block; font: 14px/1.3 system-ui, sans-serif; left: var(--marinogram-left, 80px); max-height: calc(100vh - 24px); position: fixed; top: 12px; width: 220px; z-index: 20; }
  * { box-sizing: border-box; }
  .bar { background: color-mix(in srgb, Canvas 94%, CanvasText 6%); border: 1px solid color-mix(in srgb, CanvasText 18%, transparent); border-left: 4px solid #e87500; border-radius: 8px; box-shadow: 0 2px 8px color-mix(in srgb, CanvasText 10%, transparent); color: CanvasText; max-height: calc(100vh - 24px); overflow-y: auto; padding: 8px 12px; }
  .header { align-items: center; display: flex; justify-content: space-between; margin-bottom: 6px; }
  .title { font-size: 13px; }
  .controls { display: flex; gap: 4px; }
  button { background: transparent; border: 0; color: inherit; cursor: pointer; font: inherit; }
  button:focus-visible { outline: 3px solid #e87500; outline-offset: 2px; }
  .control { border-radius: 6px; font-size: 18px; height: 30px; width: 30px; }
  .accounts { display: flex; flex-direction: column; gap: 6px; padding: 4px 2px 8px; }
  .account { align-items: center; border-radius: 8px; display: flex; gap: 8px; min-width: 0; padding: 5px; width: 100%; }
  .avatar { border-radius: 50%; flex: 0 0 auto; height: 38px; object-fit: cover; width: 38px; }
  .fallback { align-items: center; background: #737373; color: white; display: flex; font-weight: 700; justify-content: center; }
  .username { min-width: 0; overflow: hidden; text-align: start; text-overflow: ellipsis; white-space: nowrap; }
  .management { border-top: 1px solid color-mix(in srgb, CanvasText 18%, transparent); display: grid; gap: 10px; margin-top: 8px; padding-top: 10px; }
  .manage-list { display: grid; gap: 6px; list-style: none; margin: 0; padding: 0; }
  .manage-row { align-items: center; display: flex; gap: 6px; }
  .manage-name { margin-inline-end: auto; overflow: hidden; text-overflow: ellipsis; }
  .small-action, .primary-action { border: 1px solid currentColor; border-radius: 6px; padding: 5px 8px; }
  .danger { color: #d30000; }
  .add-form, .transfer-controls { align-items: end; display: flex; gap: 8px; }
  .field-label { display: grid; flex: 1; gap: 4px; }
  input, textarea { background: Canvas; border: 1px solid color-mix(in srgb, CanvasText 40%, transparent); border-radius: 6px; color: CanvasText; font: inherit; padding: 7px; width: 100%; }
  input:focus-visible, textarea:focus-visible { outline: 3px solid #e87500; outline-offset: 2px; }
  .error { color: #d30000; margin: 0; min-height: 1.3em; }
  .notice { color: #d30000; margin: 0; }
  .explanation { margin: 6px 0; }
  [hidden] { display: none !important; }
`;
