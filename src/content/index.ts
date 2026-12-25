import { installBarToggle } from './bar-toggle';
import { BrowserNavigationAdapter } from './navigation';
import {
  ensureFavouritesBar,
  ensureRecoveryBar,
  showBarNotice,
  type FavouritesBarActions,
} from './favourites-bar';
import {
  FAVOURITES_STORAGE_KEY,
  FavouritesRepository,
  InvalidFavouritesStateError,
} from '../favourites/repository';
import { createChromeStorageAdapter } from '../favourites/storage';
import type {
  FavouriteAccountMetadata,
  FavouritesState,
} from '../favourites/types';
import { createCrossTabWriteLock } from '../favourites/write-lock';
import {
  ensureProfileFavouriteButton,
  extractProfileMetadata,
  removeProfileFavouriteButton,
} from './profile-favourite-button';
import type { NavigationEvent } from './navigation';
import { ensurePostFavouriteButtons } from './post-favourite-button';
import { classifyInstagramUrl } from './page-context';
import { removeStaleHosts } from './shadow';

const repository = new FavouritesRepository(
  createChromeStorageAdapter(chrome.storage.local),
  createCrossTabWriteLock(navigator.locks),
);
const navigation = new BrowserNavigationAdapter();
const barActions: FavouritesBarActions = {
  async move(username, targetUsername) {
    render(await repository.move(username, targetUsername));
  },
  async remove(username) {
    render(await repository.remove(username));
  },
  async add(username) {
    render(await repository.add(username));
  },
  async import(serialisedState) {
    render(await repository.import(serialisedState));
  },
  export() {
    return repository.export();
  },
  async setCollapsed(collapsed) {
    render(await repository.setCollapsed(collapsed));
  },
};
navigation.subscribe((event) => {
  void renderForNavigation(event).catch(handleRenderError);
});
// Fires for changes made in any tab. This must only render: refreshing metadata
// here could make two tabs overwrite each other's avatar URLs endlessly.
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !(FAVOURITES_STORAGE_KEY in changes)) return;
  void repository.get().then(render).catch(handleRenderError);
});
removeStaleHosts(document);
installBarToggle(document);
navigation.start();

async function renderForNavigation(event: NavigationEvent): Promise<void> {
  const state = await repository.get();
  if (event.context.kind === 'profile') {
    const { username } = event.context;
    if (isFavourite(state, username)) {
      const metadata = extractProfileMetadata(document, username, event.url);
      render(await repository.updateMetadata(username, metadata));
      return;
    }
  }
  render(state);
}

function handleRenderError(error: unknown): void {
  if (!(error instanceof InvalidFavouritesStateError)) {
    console.error('Marinogram could not render', error);
    return;
  }
  ensureRecoveryBar({
    document,
    actions: {
      import: (serialisedState) => barActions.import(serialisedState),
      exportRaw: () => repository.exportRaw(),
    },
  });
}

/** Renders every control for the current page, so that none goes out of date. */
function render(state: FavouritesState): void {
  ensureFavouritesBar({ document, state, actions: barActions });
  ensurePostFavouriteButtons({
    document,
    state,
    onToggle: (username, wasFavourite, avatarUrl) =>
      toggleFavourite(
        username,
        wasFavourite,
        avatarUrl === undefined ? {} : { avatarUrl },
      ),
  });

  const url = window.location.href;
  const context = classifyInstagramUrl(url);
  if (context.kind !== 'profile') {
    removeProfileFavouriteButton(document);
    return;
  }
  const { username } = context;
  ensureProfileFavouriteButton({
    document,
    username,
    profileUrl: url,
    isFavourite: isFavourite(state, username),
    onToggle: (wasFavourite, metadata) =>
      toggleFavourite(username, wasFavourite, metadata),
  });
}

function isFavourite(state: FavouritesState, username: string): boolean {
  return state.favourites.some((favourite) => favourite.username === username);
}

/** Resolves to the star's new state, reporting failures (such as the limit). */
async function toggleFavourite(
  username: string,
  wasFavourite: boolean,
  metadata: FavouriteAccountMetadata,
): Promise<boolean> {
  showBarNotice(document, '');
  try {
    render(
      wasFavourite
        ? await repository.remove(username)
        : await repository.add(username, metadata),
    );
    return !wasFavourite;
  } catch (error) {
    showBarNotice(
      document,
      error instanceof Error ? error.message : 'Operation failed',
    );
    return wasFavourite;
  }
}
