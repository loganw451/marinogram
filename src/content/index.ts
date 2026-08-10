import { BrowserNavigationAdapter } from './navigation';
import { ensureFavouritesBar } from './favourites-bar';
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
navigation.subscribe((event) => {
  void renderForNavigation(event).catch((error: unknown) => {
    console.error('Marinogram could not render', error);
  });
});
navigation.start();

async function renderForNavigation(event: NavigationEvent): Promise<void> {
  const state = await repository.get();
  ensureFavouritesBar({ document, state });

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
      ensureFavouritesBar({ document, state: nextState });
      return !isFavourite;
    },
  });
}
