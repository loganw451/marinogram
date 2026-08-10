export const FAVOURITES_STATE_VERSION = 1 as const;

export interface FavouriteAccountV1 {
  username: string;
  avatarUrl?: string;
  displayName?: string;
}

export type FavouriteAccount = FavouriteAccountV1;

export interface FavouriteAccountMetadata {
  avatarUrl?: string;
  displayName?: string;
}

export interface FavouritesStateV1 {
  version: typeof FAVOURITES_STATE_VERSION;
  favourites: FavouriteAccountV1[];
  collapsed: boolean;
}

export type FavouritesState = FavouritesStateV1;
