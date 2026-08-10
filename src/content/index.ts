import { BrowserNavigationAdapter } from './navigation';
import {
  ensureFavouritesBar,
  type FavouritesBarActions,
} from './favourites-bar';
import { FavouritesRepository } from '../favourites/repository';
import { createChromeStorageAdapter } from '../favourites/storage';
import {
  ensureProfileFavouriteButton,
  removeProfileFavouriteButton,
} from './profile-favourite-button';
import type { NavigationEvent } from './navigation';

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
  const state = await repository.get();
  renderBarState(state);

  if (event.context.kind !== 'profile') {
    removeProfileFavouriteButton(document);
    return;
  }

  const username = event.context.username;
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
