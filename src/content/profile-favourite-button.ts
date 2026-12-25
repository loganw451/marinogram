import { classifyInstagramUrl } from './page-context';
import { INSTAGRAM_SELECTORS } from './selectors';
import { attachPrivateShadow, shadowRootOf } from './shadow';
import { trustedInstagramAvatarUrl } from '../favourites/avatar';
import type { FavouriteAccountMetadata } from '../favourites/types';

export const PROFILE_BUTTON_HOST_ID = 'marinogram-profile-favourite';

const toggleContexts = new WeakMap<
  HTMLElement,
  Pick<ProfileFavouriteButtonOptions, 'onToggle'> & { metadata: ProfileMetadata }
>();

export type ProfileMetadata = FavouriteAccountMetadata;

export interface ProfileFavouriteButtonOptions {
  document: Document;
  username: string;
  profileUrl: string;
  isFavourite: boolean;
  onToggle: (isFavourite: boolean, metadata: ProfileMetadata) => Promise<boolean>;
}

export function ensureProfileFavouriteButton(
  options: ProfileFavouriteButtonOptions,
): HTMLElement | null {
  const { document, username } = options;
  const header = document.querySelector(INSTAGRAM_SELECTORS.profileHeader);
  if (header === null) return null;

  const metadata = extractProfileMetadata(
    document,
    username,
    options.profileUrl,
  );
  const hosts = ownHosts(document);
  const existing = hosts.find((host) => header.contains(host)) ?? null;
  for (const host of hosts) {
    if (host !== existing) host.remove();
  }
  if (existing !== null) {
    if (existing.dataset.username === username) {
      toggleContexts.set(existing, { onToggle: options.onToggle, metadata });
      updateButton(existing, options.isFavourite);
      return existing;
    }
    existing.remove();
  }

  const host = document.createElement('span');
  host.id = PROFILE_BUTTON_HOST_ID;
  host.dataset.username = username;
  host.setAttribute('data-marinogram-owned', '');
  const shadow = attachPrivateShadow(host);
  const style = document.createElement('style');
  style.textContent = CSS;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'star';
  button.addEventListener('click', () => {
    const context = toggleContexts.get(host);
    if (context === undefined) return;
    button.disabled = true;
    void context
      .onToggle(
        button.getAttribute('aria-pressed') === 'true',
        context.metadata,
      )
      .then((isFavourite) => {
        updateButton(host, isFavourite);
      })
      .finally(() => {
        button.disabled = false;
      });
  });
  shadow.append(style, button);
  toggleContexts.set(host, { onToggle: options.onToggle, metadata });
  updateButton(host, options.isFavourite);
  header.append(host);
  return host;
}

export function removeProfileFavouriteButton(document: Document): void {
  for (const host of ownHosts(document)) host.remove();
}

function ownHosts(document: Document): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(`#${PROFILE_BUTTON_HOST_ID}`),
  ).filter((host) => shadowRootOf(host) !== undefined);
}

export function extractProfileMetadata(
  document: Document,
  username: string,
  profileUrl: string,
): ProfileMetadata {
  const requestedContext = classifyInstagramUrl(profileUrl);
  if (requestedContext.kind !== 'profile' || requestedContext.username !== username) {
    return {};
  }

  const metadata: ProfileMetadata = {};
  const canonicalUrl = contentOf(document, INSTAGRAM_SELECTORS.openGraphUrl);
  const canonicalContext =
    canonicalUrl === undefined ? undefined : classifyInstagramUrl(canonicalUrl);
  if (canonicalContext?.kind === 'profile' && canonicalContext.username === username) {
    const title = contentOf(document, INSTAGRAM_SELECTORS.openGraphTitle);
    if (title !== undefined) {
      const suffix = ` (@${username})`;
      const suffixIndex = title.toLowerCase().indexOf(suffix.toLowerCase());
      if (suffixIndex > 0) metadata.displayName = title.slice(0, suffixIndex).trim();
    }

    metadata.avatarUrl = trustedInstagramAvatarUrl(
      contentOf(document, INSTAGRAM_SELECTORS.openGraphImage),
    );
  }

  metadata.avatarUrl ??= profileHeaderAvatar(document, username);
  return metadata;
}

function profileHeaderAvatar(
  document: Document,
  username: string,
): string | undefined {
  const normalisedUsername = username.toLowerCase();
  const images = document.querySelectorAll<HTMLImageElement>(
    INSTAGRAM_SELECTORS.profileHeaderImages,
  );
  for (const image of images) {
    const label = image.alt.toLowerCase();
    if (label.includes(normalisedUsername) && label.includes('profile picture')) {
      const avatarUrl = trustedInstagramAvatarUrl(image.currentSrc || image.src);
      if (avatarUrl !== undefined) return avatarUrl;
    }
  }
  return undefined;
}

function updateButton(host: HTMLElement, isFavourite: boolean): void {
  const button = shadowRootOf(host)?.querySelector<HTMLButtonElement>('button');
  if (button === null || button === undefined) return;
  const username = host.dataset.username ?? '';
  button.setAttribute('aria-pressed', String(isFavourite));
  button.setAttribute(
    'aria-label',
    isFavourite
      ? `Remove @${username} from favourites`
      : `Add @${username} to favourites`,
  );
  button.textContent = isFavourite ? '★' : '☆';
  button.title = button.getAttribute('aria-label') ?? '';
}

function contentOf(document: Document, selector: string): string | undefined {
  const content = document.querySelector<HTMLMetaElement>(selector)?.content.trim();
  return content === '' ? undefined : content;
}

const CSS = `
  :host { display: inline-flex; margin-inline-start: 8px; vertical-align: middle; }
  .star { align-items: center; background: transparent; border: 1px solid currentColor; border-radius: 8px; color: inherit; cursor: pointer; display: inline-flex; font: 22px/1 system-ui, sans-serif; height: 34px; justify-content: center; padding: 0; width: 38px; }
  .star:hover { background: color-mix(in srgb, currentColor 10%, transparent); }
  .star:focus-visible { outline: 3px solid #0095f6; outline-offset: 2px; }
  .star:disabled { cursor: wait; opacity: 0.55; }
`;
