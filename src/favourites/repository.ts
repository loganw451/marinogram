import {
  FAVOURITES_STATE_VERSION,
  type FavouriteAccount,
  type FavouriteAccountMetadata,
  type FavouritesState,
} from './types';
import type { FavouritesStorage } from './storage';
import { trustedInstagramAvatarUrl } from './avatar';

export const FAVOURITES_STORAGE_KEY = 'favouritesState';
export const MAX_FAVOURITES = 500;
export const MAX_IMPORT_LENGTH = 1_000_000;

const USERNAME_PATTERN = /^[a-z0-9._]{1,30}$/;

export class InvalidFavouritesStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidFavouritesStateError';
  }
}

export class FavouritesRepository {
  readonly #storage: FavouritesStorage;

  constructor(storage: FavouritesStorage) {
    this.#storage = storage;
  }

  async get(): Promise<FavouritesState> {
    const stored = await this.#storage.get(FAVOURITES_STORAGE_KEY);
    if (stored === undefined) {
      return emptyState();
    }

    return parseState(stored);
  }

  async add(
    username: string,
    metadata: FavouriteAccountMetadata = {},
  ): Promise<FavouritesState> {
    const normalisedUsername = normaliseUsername(username);
    const validatedAvatarUrl = validateAvatarUrl(metadata.avatarUrl);
    const validatedDisplayName = validateDisplayName(metadata.displayName);
    const state = await this.get();

    if (
      state.favourites.some(
        (favourite) => favourite.username === normalisedUsername,
      )
    ) {
      return state;
    }

    return this.#save({
      ...state,
      favourites: [
        ...state.favourites,
        account(normalisedUsername, validatedAvatarUrl, validatedDisplayName),
      ],
    });
  }

  async remove(username: string): Promise<FavouritesState> {
    const normalisedUsername = normaliseUsername(username);
    const state = await this.get();
    const favourites = state.favourites.filter(
      (favourite) => favourite.username !== normalisedUsername,
    );

    if (favourites.length === state.favourites.length) {
      return state;
    }

    return this.#save({ ...state, favourites });
  }

  async reorder(fromIndex: number, toIndex: number): Promise<FavouritesState> {
    const state = await this.get();
    assertValidIndex(fromIndex, state.favourites.length, 'fromIndex');
    assertValidIndex(toIndex, state.favourites.length, 'toIndex');

    if (fromIndex === toIndex) {
      return state;
    }

    const favourites = [...state.favourites];
    const [moved] = favourites.splice(fromIndex, 1);
    if (moved === undefined) {
      throw new RangeError('fromIndex is outside the favourites list');
    }
    favourites.splice(toIndex, 0, moved);

    return this.#save({ ...state, favourites });
  }

  async import(serialisedState: string): Promise<FavouritesState> {
    if (serialisedState.length > MAX_IMPORT_LENGTH) {
      throw new InvalidFavouritesStateError('Import is too large');
    }
    let decoded: unknown;
    try {
      decoded = JSON.parse(serialisedState) as unknown;
    } catch {
      throw new InvalidFavouritesStateError('Import is not valid JSON');
    }

    // Validation completes before storage is touched, making invalid imports atomic.
    const state = parseState(decoded);
    return this.#save(state);
  }

  async export(): Promise<string> {
    return JSON.stringify(await this.get(), null, 2);
  }

  async setCollapsed(collapsed: boolean): Promise<FavouritesState> {
    const state = await this.get();
    if (state.collapsed === collapsed) return state;
    return this.#save({ ...state, collapsed });
  }

  async updateMetadata(
    username: string,
    metadata: FavouriteAccountMetadata,
  ): Promise<FavouritesState> {
    const normalisedUsername = normaliseUsername(username);
    const state = await this.get();
    const index = state.favourites.findIndex(
      (favourite) => favourite.username === normalisedUsername,
    );
    if (index < 0) return state;

    const current = state.favourites[index];
    if (current === undefined) return state;
    const avatarUrl =
      metadata.avatarUrl === undefined
        ? current.avatarUrl
        : validateAvatarUrl(metadata.avatarUrl);
    const displayName =
      metadata.displayName === undefined
        ? current.displayName
        : validateDisplayName(metadata.displayName);
    if (
      avatarUrl === current.avatarUrl &&
      displayName === current.displayName
    ) {
      return state;
    }

    const favourites = [...state.favourites];
    favourites[index] = account(normalisedUsername, avatarUrl, displayName);
    return this.#save({ ...state, favourites });
  }

  async #save(state: FavouritesState): Promise<FavouritesState> {
    await this.#storage.set(FAVOURITES_STORAGE_KEY, state);
    return cloneState(state);
  }
}

export function normaliseUsername(username: string): string {
  const normalised = username.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(normalised)) {
    throw new TypeError(
      'Username must be 1–30 letters, numbers, periods, or underscores',
    );
  }
  return normalised;
}

function emptyState(): FavouritesState {
  return {
    version: FAVOURITES_STATE_VERSION,
    favourites: [],
    collapsed: false,
  };
}

function parseState(value: unknown): FavouritesState {
  if (!isRecord(value)) {
    throw new InvalidFavouritesStateError('State must be an object');
  }
  if (value.version !== FAVOURITES_STATE_VERSION) {
    throw new InvalidFavouritesStateError('Unsupported state version');
  }
  if (!Array.isArray(value.favourites)) {
    throw new InvalidFavouritesStateError('Favourites must be an array');
  }
  if (value.favourites.length > MAX_FAVOURITES) {
    throw new InvalidFavouritesStateError('State contains too many favourites');
  }

  const seen = new Set<string>();
  const favourites: FavouriteAccount[] = value.favourites.map(
    (candidate, index) => {
      if (!isRecord(candidate) || typeof candidate.username !== 'string') {
        throw new InvalidFavouritesStateError(
          `Favourite at index ${String(index)} is invalid`,
        );
      }

      let username: string;
      try {
        username = normaliseUsername(candidate.username);
      } catch {
        throw new InvalidFavouritesStateError(
          `Favourite at index ${String(index)} has an invalid username`,
        );
      }

      if (seen.has(username)) {
        throw new InvalidFavouritesStateError(
          `Import contains duplicate username: ${username}`,
        );
      }
      seen.add(username);
      let avatarUrl: string | undefined;
      let displayName: string | undefined;
      try {
        avatarUrl = validateAvatarUrl(candidate.avatarUrl);
        displayName = validateDisplayName(candidate.displayName);
      } catch {
        throw new InvalidFavouritesStateError(
          `Favourite at index ${String(index)} has invalid optional metadata`,
        );
      }
      return account(username, avatarUrl, displayName);
    },
  );

  if (value.collapsed !== undefined && typeof value.collapsed !== 'boolean') {
    throw new InvalidFavouritesStateError('Collapsed state must be a boolean');
  }

  return {
    version: FAVOURITES_STATE_VERSION,
    favourites,
    collapsed: value.collapsed ?? false,
  };
}

function assertValidIndex(index: number, length: number, name: string): void {
  if (!Number.isInteger(index) || index < 0 || index >= length) {
    throw new RangeError(`${name} is outside the favourites list`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cloneState(state: FavouritesState): FavouritesState {
  return {
    version: state.version,
    favourites: state.favourites.map(({ username, avatarUrl, displayName }) =>
      account(username, avatarUrl, displayName),
    ),
    collapsed: state.collapsed,
  };
}

function validateAvatarUrl(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new TypeError('Avatar URL must be a string');
  const avatarUrl = trustedInstagramAvatarUrl(value);
  if (avatarUrl === undefined) {
    throw new TypeError('Avatar URL must use an Instagram image host');
  }
  return avatarUrl;
}

function validateDisplayName(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new TypeError('Display name must be a string');
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 150) {
    throw new TypeError('Display name must contain 1–150 characters');
  }
  return trimmed;
}

function account(
  username: string,
  avatarUrl?: string,
  displayName?: string,
): FavouriteAccount {
  return {
    username,
    ...(avatarUrl === undefined ? {} : { avatarUrl }),
    ...(displayName === undefined ? {} : { displayName }),
  };
}
