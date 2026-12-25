import { BrowserNavigationAdapter } from './navigation';
import {
  ensureFavouritesBar,
  ensureRecoveryBar,
  showBarNotice,
  type FavouritesBarActions,
} from './favourites-bar';
import {
  FavouritesRepository,
  InvalidFavouritesStateError,
} from '../favourites/repository';
import { createChromeStorageAdapter } from '../favourites/storage';
import { createCrossTabWriteLock } from '../favourites/write-lock';
import {
  ensureProfileFavouriteButton,
  extractProfileMetadata,
  removeProfileFavouriteButton,
} from './profile-favourite-button';
import type { NavigationEvent } from './navigation';
import { ensurePostFavouriteButtons } from './post-favourite-button';
import { removeStaleHosts } from './shadow';

const repository = new FavouritesRepository(
  createChromeStorageAdapter(chrome.storage.local),
  createCrossTabWriteLock(navigator.locks),
);
const navigation = new BrowserNavigationAdapter();
const barActions: FavouritesBarActions = {
  async reorder(fromIndex, toIndex) {
    renderBarState(await repository.reorder(fromIndex, toIndex));
  },
  async remove(username) {
    renderBarState(await repository.remove(username));
  },
  async add(username) {
    renderBarState(await repository.add(username));
  },
  async import(serialisedState) {
    renderBarState(await repository.import(serialisedState));
  },
  export() {
    return repository.export();
  },
  async setCollapsed(collapsed) {
    renderBarState(await repository.setCollapsed(collapsed));
  },
};
navigation.subscribe((event) => {
  void renderForNavigation(event).catch((error: unknown) => {
    if (error instanceof InvalidFavouritesStateError) {
      ensureRecoveryBar({
        document,
        actions: {
          import: (serialisedState) => barActions.import(serialisedState),
          exportRaw: () => repository.exportRaw(),
        },
      });
      return;
    }
    console.error('Marinogram could not render', error);
  });
});
removeStaleHosts(document);
navigation.start();

async function renderForNavigation(event: NavigationEvent): Promise<void> {
  let state = await repository.get();

  if (event.context.kind !== 'profile') {
    renderBarState(state);
    renderPostButtons(state);
    removeProfileFavouriteButton(document);
    return;
  }

  const username = event.context.username;
  const metadata = extractProfileMetadata(document, username, event.url);
  if (state.favourites.some((favourite) => favourite.username === username)) {
    state = await repository.updateMetadata(username, metadata);
  }
  renderBarState(state);
  renderPostButtons(state);
  ensureProfileFavouriteButton({
    document,
    username,
    profileUrl: event.url,
    isFavourite: state.favourites.some(
      (favourite) => favourite.username === username,
    ),
    onToggle: (isFavourite, metadata) =>
      toggleWithNotice(isFavourite, async () => {
        renderBarState(
          isFavourite
            ? await repository.remove(username)
            : await repository.add(username, metadata),
        );
      }),
  });
}

function renderBarState(state: Awaited<ReturnType<typeof repository.get>>): void {
  ensureFavouritesBar({ document, state, actions: barActions });
}

function renderPostButtons(
  state: Awaited<ReturnType<typeof repository.get>>,
): void {
  ensurePostFavouriteButtons({
    document,
    state,
    onToggle: (username, isFavourite, avatarUrl) =>
      toggleWithNotice(isFavourite, async () => {
        const nextState = isFavourite
          ? await repository.remove(username)
          : await repository.add(
              username,
              avatarUrl === undefined ? {} : { avatarUrl },
            );
        renderBarState(nextState);
        renderPostButtons(nextState);
      }),
  });
}

/** Resolves to the star's new state, reporting failures (such as the limit). */
async function toggleWithNotice(
  isFavourite: boolean,
  toggle: () => Promise<void>,
): Promise<boolean> {
  showBarNotice(document, '');
  try {
    await toggle();
    return !isFavourite;
  } catch (error) {
    showBarNotice(
      document,
      error instanceof Error ? error.message : 'Operation failed',
    );
    return isFavourite;
  }
}
