import type { FavouritesState } from '../favourites/types';
import { trustedInstagramAvatarUrl } from '../favourites/avatar';
import { classifyInstagramUrl } from './page-context';
import { INSTAGRAM_SELECTORS } from './selectors';
import { attachPrivateShadow, shadowRootOf } from './shadow';

export const POST_FAVOURITE_ATTRIBUTE = 'data-marinogram-post-favourite';

export interface PostFavouriteButtonsOptions {
  document: Document;
  state: FavouritesState;
  onToggle: (
    username: string,
    isFavourite: boolean,
    avatarUrl?: string,
  ) => Promise<boolean>;
}

interface ToggleContext {
  username: string;
  avatarUrl?: string;
  onToggle: PostFavouriteButtonsOptions['onToggle'];
}

const toggleContexts = new WeakMap<HTMLElement, ToggleContext>();

export function ensurePostFavouriteButtons({
  document,
  state,
  onToggle,
}: PostFavouriteButtonsOptions): void {
  const articlePosts = Array.from(
    document.querySelectorAll<HTMLElement>(INSTAGRAM_SELECTORS.feedPosts),
  );
  const fallbackMain = document.querySelector<HTMLElement>(
    INSTAGRAM_SELECTORS.mainContent,
  );
  const posts =
    articlePosts.length > 0
      ? articlePosts
      : fallbackMain === null
        ? []
        : [fallbackMain];
  for (const post of posts) {
    const username = postUsername(post);
    const saveControl = postSaveControl(post);
    if (username === undefined || saveControl === null) continue;

    const hosts = Array.from(
      post.querySelectorAll<HTMLElement>(`[${POST_FAVOURITE_ATTRIBUTE}]`),
    ).filter((host) => shadowRootOf(host) !== undefined);
    const existing = hosts[0] ?? null;
    for (const host of hosts.slice(1)) host.remove();
    const isFavourite = state.favourites.some(
      (favourite) => favourite.username === username,
    );
    const context: ToggleContext = {
      username,
      onToggle,
      ...postAvatarUrl(post, username),
    };

    if (existing !== null) {
      toggleContexts.set(existing, context);
      updateButton(existing, isFavourite);
      continue;
    }

    const host = document.createElement('span');
    host.setAttribute(POST_FAVOURITE_ATTRIBUTE, '');
    host.setAttribute('data-marinogram-owned', '');
    const shadow = attachPrivateShadow(host);
    const style = document.createElement('style');
    style.textContent = CSS;
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => {
      const latest = toggleContexts.get(host);
      if (latest === undefined) return;
      button.disabled = true;
      void latest
        .onToggle(
          latest.username,
          button.getAttribute('aria-pressed') === 'true',
          latest.avatarUrl,
        )
        .then((nextFavourite) => updateButton(host, nextFavourite))
        .finally(() => {
          button.disabled = false;
        });
    });
    shadow.append(style, button);
    toggleContexts.set(host, context);
    updateButton(host, isFavourite);
    insertionTarget(saveControl).before(host);
  }
}

function postSaveControl(post: HTMLElement): HTMLElement | null {
  const labelled = post.querySelector(INSTAGRAM_SELECTORS.postSaveIcons);
  if (labelled === null) return null;
  const interactive = labelled.closest('button, [role="button"]');
  return interactive instanceof HTMLElement
    ? interactive
    : labelled instanceof HTMLElement
      ? labelled
      : null;
}

function postUsername(post: HTMLElement): string | undefined {
  const links = post.querySelectorAll<HTMLAnchorElement>(
    INSTAGRAM_SELECTORS.postProfileLinks,
  );
  for (const link of links) {
    const context = classifyInstagramUrl(link.href);
    if (context.kind === 'profile') return context.username;
  }
  return undefined;
}

function postAvatarUrl(
  post: HTMLElement,
  username: string,
): { avatarUrl?: string } {
  const images = post.querySelectorAll<HTMLImageElement>(
    INSTAGRAM_SELECTORS.postHeaderImages,
  );
  for (const image of images) {
    const label = image.alt.toLowerCase();
    if (label.includes(username) && label.includes('profile picture')) {
      const avatarUrl = trustedInstagramAvatarUrl(image.currentSrc || image.src);
      if (avatarUrl !== undefined) return { avatarUrl };
    }
  }
  return {};
}

function insertionTarget(saveControl: HTMLElement): HTMLElement {
  const parent = saveControl.parentElement;
  return parent !== null && parent.children.length === 1 ? parent : saveControl;
}

function updateButton(host: HTMLElement, isFavourite: boolean): void {
  const button = shadowRootOf(host)?.querySelector<HTMLButtonElement>('button');
  const username = toggleContexts.get(host)?.username;
  if (button === null || button === undefined || username === undefined) return;
  button.setAttribute('aria-pressed', String(isFavourite));
  button.setAttribute(
    'aria-label',
    isFavourite
      ? `Remove @${username} from favourites`
      : `Add @${username} to favourites`,
  );
  button.title = button.getAttribute('aria-label') ?? '';
  button.textContent = isFavourite ? '★' : '☆';
}

const CSS = `
  :host { align-items: center; display: inline-flex; margin-inline: 8px; }
  button { align-items: center; background: transparent; border: 0; border-radius: 6px; color: inherit; cursor: pointer; display: inline-flex; font: 24px/1 system-ui, sans-serif; height: 32px; justify-content: center; padding: 2px; width: 32px; }
  button:hover { background: color-mix(in srgb, currentColor 10%, transparent); }
  button:focus-visible { outline: 3px solid #0095f6; outline-offset: 2px; }
  button:disabled { cursor: wait; opacity: 0.55; }
`;
