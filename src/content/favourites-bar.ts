import type { FavouriteAccount, FavouritesState } from '../favourites/types';
import { INSTAGRAM_SELECTORS } from './selectors';
import { attachPrivateShadow, shadowRootOf } from './shadow';

export const FAVOURITES_BAR_HOST_ID = 'marinogram-favourites-bar';
export const OPEN_SETTINGS_EVENT = 'marinogram:open-settings';

// Kept out of the DOM, where Instagram's scripts could read the favourites.
const renderedSignatures = new WeakMap<HTMLElement, string>();
const RECOVERY_SIGNATURE = 'recovery';

const BAR_WIDTH = 220;
const VIEWPORT_MARGIN = 12;
const MIN_BAR_SPACE = 360;

// Held here rather than in the drag data: Instagram's scripts can read that, and
// anything else dropped on the bar must not be mistaken for an account.
let draggedUsername: string | undefined;

export interface FavouritesBarOptions {
  document: Document;
  state: FavouritesState;
  navigate?: (url: string) => void;
  actions?: FavouritesBarActions;
  confirmImport?: () => boolean;
  downloadExport?: (json: string) => void;
}

export interface FavouritesBarActions {
  move(username: string, targetUsername: string): Promise<void>;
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
    const view = captureView(shadow);
    shadow.replaceChildren();
    renderBar(
      shadow,
      state,
      navigate,
      actions,
      confirmImport,
      downloadExport,
    );
    restoreView(shadow, view, state);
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

/** Shows a message in the bar itself, opening it if there is one to read. */
export function showBarNotice(document: Document, message: string): void {
  const notice = shadowRootOf(ownBarHost(document))?.querySelector('.notice');
  if (notice === null || notice === undefined) return;
  notice.textContent = message;
  if (message !== '') setBarOpen(document, true);
}

/** The bar created by this content script, if it is on the page. */
export function ownBarHost(document: Document): HTMLElement | undefined {
  return Array.from(
    document.querySelectorAll<HTMLElement>(`#${FAVOURITES_BAR_HOST_ID}`),
  ).find((host) => shadowRootOf(host) !== undefined);
}

export function isBarOpen(document: Document): boolean {
  return ownBarHost(document)?.hidden === false;
}

export function setBarOpen(
  document: Document,
  open: boolean,
  { focus = false }: { focus?: boolean } = {},
): void {
  const host = ownBarHost(document);
  if (host === undefined) return;
  if (open && host.hidden) positionBesideHome(host, document);
  host.hidden = !open;
  if (!open || !focus) return;
  const shadow = shadowRootOf(host);
  const target =
    shadow?.querySelector<HTMLElement>('.accounts:not([hidden]) .account') ??
    shadow?.querySelector<HTMLElement>('button');
  target?.focus({ preventScroll: true });
}

interface BarView {
  managementOpen: boolean;
  scrollTop: number;
  usernameDraft: string;
  transferDraft: string;
  focusLabel: string | null;
  focusedRow: number;
  selection: [number | null, number | null] | undefined;
}

/** Records what the user was doing, so that a re-render does not interrupt it. */
function captureView(shadow: ShadowRoot): BarView | undefined {
  const management = shadow.querySelector<HTMLElement>('.management');
  if (management === null) return undefined;
  const focused = shadow.activeElement;
  const row = focused?.closest('.manage-row') ?? null;
  return {
    managementOpen: !management.hidden,
    scrollTop: shadow.querySelector('.bar')?.scrollTop ?? 0,
    usernameDraft: shadow.querySelector('input')?.value ?? '',
    transferDraft: shadow.querySelector('textarea')?.value ?? '',
    focusLabel: focused?.getAttribute('aria-label') ?? null,
    focusedRow:
      row === null
        ? -1
        : Array.from(shadow.querySelectorAll('.manage-row')).indexOf(row),
    selection: isTextField(focused)
      ? [focused.selectionStart, focused.selectionEnd]
      : undefined,
  };
}

function restoreView(
  shadow: ShadowRoot,
  view: BarView | undefined,
  state: FavouritesState,
): void {
  if (view === undefined) return;
  if (view.managementOpen) setManagementOpen(shadow, true);

  const input = shadow.querySelector('input');
  const added = view.usernameDraft.trim().toLowerCase();
  if (
    input !== null &&
    !state.favourites.some(({ username }) => username === added)
  ) {
    input.value = view.usernameDraft;
  }
  const transfer = shadow.querySelector('textarea');
  if (transfer !== null) transfer.value = view.transferDraft;

  if (view.focusLabel !== null) {
    const target = focusTarget(shadow, view.focusLabel, view.focusedRow);
    target?.focus({ preventScroll: true });
    if (view.selection !== undefined && isTextField(target)) {
      target.setSelectionRange(...view.selection);
    }
  }
  const bar = shadow.querySelector('.bar');
  if (bar !== null) bar.scrollTop = view.scrollTop;
}

function focusTarget(
  shadow: ShadowRoot,
  label: string,
  rowIndex: number,
): HTMLElement | null {
  const same = Array.from(
    shadow.querySelectorAll<HTMLElement>('[aria-label]'),
  ).find((node) => node.getAttribute('aria-label') === label);
  if (same !== undefined && !(same instanceof HTMLButtonElement && same.disabled)) {
    return same;
  }
  // The account reached an end of the list, so its button is now disabled.
  const sibling = same
    ?.closest('.manage-row')
    ?.querySelector<HTMLButtonElement>('button:not(:disabled)');
  if (sibling !== null && sibling !== undefined) return sibling;
  // The account was deleted. Focus the next row itself, not its Delete button,
  // so that holding or repeating Enter cannot delete another account.
  const rows = shadow.querySelectorAll<HTMLElement>('.manage-row');
  return rowIndex < 0
    ? null
    : (rows[Math.min(rowIndex, rows.length - 1)] ??
        shadow.querySelector('input'));
}

function isTextField(
  node: Element | null,
): node is HTMLInputElement | HTMLTextAreaElement {
  return node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement;
}

function setManagementOpen(shadow: ShadowRoot, open: boolean): void {
  const management = shadow.querySelector<HTMLElement>('.management');
  const settings = shadow.querySelector('.settings');
  if (management === null || settings === null) return;
  management.hidden = !open;
  settings.setAttribute('aria-expanded', String(open));
  settings.setAttribute(
    'aria-label',
    open ? 'Close favourites settings' : 'Open favourites settings',
  );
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
    host.hidden = true;
    current = { host, shadow: attachPrivateShadow(host) };
    document.body.append(host);
  }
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
  const settings = button('Open favourites settings', 'control settings');
  settings.textContent = '⚙';
  controls.append(collapse, settings);
  header.append(title, controls);

  const notice = element('p', 'notice');
  notice.setAttribute('role', 'alert');

  const list = element('div', 'accounts');
  list.id = 'marinogram-account-list';
  list.hidden = state.collapsed;
  state.favourites.forEach((account) => {
    list.append(createAccountItem(account, navigate, actions, notice));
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
    setManagementOpen(shadow, management.hidden);
    shadow.host.dispatchEvent(
      new CustomEvent(OPEN_SETTINGS_EVENT, { bubbles: true, composed: true }),
    );
  });
  settings.setAttribute('aria-expanded', 'false');
  list.addEventListener('keydown', handleAccountKeydown);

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
    row.tabIndex = -1;
    const previous = state.favourites[index - 1]?.username;
    const next = state.favourites[index + 1]?.username;
    const name = element('span', 'manage-name');
    name.textContent = `@${account.username}`;
    const moveLeft = button(`Move @${account.username} left`, 'small-action');
    moveLeft.textContent = '←';
    moveLeft.disabled = previous === undefined || actions === undefined;
    const moveRight = button(`Move @${account.username} right`, 'small-action');
    moveRight.textContent = '→';
    moveRight.disabled = next === undefined || actions === undefined;
    const remove = button(`Delete @${account.username}`, 'small-action danger');
    remove.textContent = 'Delete';
    remove.disabled = actions === undefined;
    moveLeft.addEventListener('click', () => {
      if (actions !== undefined && previous !== undefined) {
        run(actions.move(account.username, previous), error);
      }
    });
    moveRight.addEventListener('click', () => {
      if (actions !== undefined && next !== undefined) {
        run(actions.move(account.username, next), error);
      }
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
  addInput.setAttribute('aria-label', 'Add username');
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
  transfer.setAttribute('aria-label', 'Favourites JSON');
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

function positionBesideHome(host: HTMLElement, document: Document): void {
  const view = document.defaultView;
  const home = document.querySelector(INSTAGRAM_SELECTORS.homeLink);
  if (view === null || home === null) return;
  const rect = home.getBoundingClientRect();
  const left = Math.min(
    rect.right + 8,
    view.innerWidth - BAR_WIDTH - VIEWPORT_MARGIN,
  );
  // In narrow windows Home sits at the bottom, so leave room to show the list.
  const top = Math.min(rect.top, view.innerHeight - MIN_BAR_SPACE);
  host.style.left = `${String(Math.max(VIEWPORT_MARGIN, left))}px`;
  host.style.top = `${String(Math.max(VIEWPORT_MARGIN, top))}px`;
  host.style.setProperty('--marinogram-top', host.style.top);
}

function createAccountItem(
  account: FavouriteAccount,
  navigate: (url: string) => void,
  actions: FavouritesBarActions | undefined,
  notice: HTMLElement,
): HTMLButtonElement {
  const item = button(`Open @${account.username}`, 'account');
  item.dataset.username = account.username;
  item.draggable = actions !== undefined;
  item.addEventListener('dragstart', () => {
    draggedUsername = account.username;
  });
  item.addEventListener('dragend', () => {
    draggedUsername = undefined;
  });
  item.addEventListener('dragover', (event) => {
    if (actions !== undefined && draggedUsername !== undefined) {
      event.preventDefault();
    }
  });
  item.addEventListener('drop', (event) => {
    const dragged = draggedUsername;
    draggedUsername = undefined;
    if (actions === undefined || dragged === undefined) return;
    event.preventDefault();
    if (dragged !== account.username) {
      run(actions.move(dragged, account.username), notice);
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
  :host { color-scheme: light dark; display: block; font: 14px/1.3 system-ui, sans-serif; left: 80px; position: fixed; top: 12px; width: ${String(BAR_WIDTH)}px; z-index: 20; }
  :host([hidden]) { display: none; }
  * { box-sizing: border-box; }
  .bar { background: color-mix(in srgb, Canvas 94%, CanvasText 6%); border: 1px solid color-mix(in srgb, CanvasText 18%, transparent); border-left: 4px solid #e87500; border-radius: 8px; box-shadow: 0 2px 8px color-mix(in srgb, CanvasText 10%, transparent); color: CanvasText; max-height: calc(100vh - var(--marinogram-top, 12px) - 12px); overflow-y: auto; padding: 8px 12px; }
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
  .manage-row:focus { outline: 2px solid #e87500; outline-offset: 2px; }
  .explanation { margin: 6px 0; }
  [hidden] { display: none !important; }
`;
