import { BrowserNavigationAdapter } from './navigation';
import { ensureFavouritesBar } from './favourites-bar';
import { FavouritesRepository } from '../favourites/repository';
import { createChromeStorageAdapter } from '../favourites/storage';

const repository = new FavouritesRepository(
  createChromeStorageAdapter(chrome.storage.local),
);
const navigation = new BrowserNavigationAdapter();
navigation.subscribe(() => {
  void repository.get().then((state) => {
    ensureFavouritesBar({ document, state });
  });
});
navigation.start();
