import { BrowserNavigationAdapter } from './navigation';
import {
  ensureFavouritesBar,
  type FavouritesBarActions,
} from './favourites-bar';
import { FavouritesRepository } from '../favourites/repository';
import { createChromeStorageAdapter } from '../favourites/storage';
import {
  ensureProfileFavouriteButton,
  extractProfileMetadata,
  removeProfileFavouriteButton,
} from './profile-favourite-button';
import type { NavigationEvent } from './navigation';
import { ensurePostFavouriteButtons } from './post-favourite-button';

const repository = new FavouritesRepository(
  createChromeStorageAdapter(chrome.storage.local),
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
    console.error('Marinogram could not render', error);
  });
});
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
    async onToggle(isFavourite, metadata) {
      const nextState = isFavourite
        ? await repository.remove(username)
        : await repository.add(username, metadata);
      renderBarState(nextState);
      return !isFavourite;
    },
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
    async onToggle(username, isFavourite, avatarUrl) {
      const nextState = isFavourite
        ? await repository.remove(username)
        : await repository.add(
            username,
            avatarUrl === undefined ? {} : { avatarUrl },
          );
      renderBarState(nextState);
      renderPostButtons(nextState);
      return !isFavourite;
    },
  });
}
