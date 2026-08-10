export interface FavouritesStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export interface ChromeStorageArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export function createChromeStorageAdapter(
  storageArea: ChromeStorageArea,
): FavouritesStorage {
  return {
    async get(key) {
      const values = await storageArea.get(key);
      return values[key];
    },
    async set(key, value) {
      await storageArea.set({ [key]: value });
    },
  };
}
