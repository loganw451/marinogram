import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  FAVOURITES_STORAGE_KEY,
  FavouritesLimitError,
  FavouritesRepository,
  InvalidFavouritesStateError,
  MAX_FAVOURITES,
  MAX_IMPORT_LENGTH,
  normaliseUsername,
} from './repository';
import {
  createChromeStorageAdapter,
  type FavouritesStorage,
} from './storage';

class MemoryStorage implements FavouritesStorage {
  value: unknown;
  setCalls = 0;

  get(): Promise<unknown> {
    return Promise.resolve(this.value);
  }

  set(_key: string, value: unknown): Promise<void> {
    this.setCalls += 1;
    this.value = structuredClone(value);
    return Promise.resolve();
  }
}

describe('FavouritesRepository', () => {
  let storage: MemoryStorage;
  let repository: FavouritesRepository;

  beforeEach(() => {
    storage = new MemoryStorage();
    repository = new FavouritesRepository(storage);
  });

  it('returns an empty versioned state when nothing is stored', async () => {
    await expect(repository.get()).resolves.toEqual({
      version: 1,
      favourites: [],
      collapsed: false,
    });
  });

  it('adds normalised usernames and persists their order', async () => {
    await repository.add('  Alice.Smith  ');
    await expect(repository.add('BOB_2')).resolves.toEqual({
      version: 1,
      favourites: [{ username: 'alice.smith' }, { username: 'bob_2' }],
      collapsed: false,
    });
  });

  it('prevents case-insensitive duplicates without writing', async () => {
    await repository.add('Alice');
    const writesAfterFirstAdd = storage.setCalls;

    await expect(repository.add('ALICE')).resolves.toEqual({
      version: 1,
      favourites: [{ username: 'alice' }],
      collapsed: false,
    });
    expect(storage.setCalls).toBe(writesAfterFirstAdd);
  });

  it('removes case-insensitively and leaves missing names unchanged', async () => {
    await repository.add('Alice');
    await repository.add('Bob');
    await expect(repository.remove('ALICE')).resolves.toEqual({
      version: 1,
      favourites: [{ username: 'bob' }],
      collapsed: false,
    });
    const writesAfterRemove = storage.setCalls;
    await repository.remove('missing');
    expect(storage.setCalls).toBe(writesAfterRemove);
  });

  it('moves accounts by name and ignores accounts that are gone', async () => {
    await repository.add('alice');
    await repository.add('bob');
    await repository.add('carol');
    const names = async (operation: ReturnType<FavouritesRepository['move']>) =>
      (await operation).favourites.map(({ username }) => username);

    expect(await names(repository.move('Alice', 'carol'))).toEqual(['bob', 'carol', 'alice']);
    expect(await names(repository.move('alice', 'carol'))).toEqual(['bob', 'alice', 'carol']);
    const writes = storage.setCalls;
    expect(await names(repository.move('gone', 'bob'))).toEqual(['bob', 'alice', 'carol']);
    expect(await names(repository.move('bob', 'gone'))).toEqual(['bob', 'alice', 'carol']);
    expect(await names(repository.move('bob', 'bob'))).toEqual(['bob', 'alice', 'carol']);
    expect(storage.setCalls).toBe(writes);
  });

  it('imports, normalises, persists, and exports versioned JSON', async () => {
    await repository.import(
      JSON.stringify({
        version: 1,
        favourites: [{ username: 'Alice' }, { username: 'BOB' }],
      }),
    );

    expect(JSON.parse(await repository.export())).toEqual({
      version: 1,
      favourites: [{ username: 'alice' }, { username: 'bob' }],
      collapsed: false,
    });
  });

  it.each([
    ['not JSON', '{'],
    ['a non-object', 'null'],
    ['an unsupported version', '{"version":2,"favourites":[]}'],
    ['a missing list', '{"version":1}'],
    [
      'an invalid collapsed state',
      '{"version":1,"favourites":[],"collapsed":"yes"}',
    ],
    [
      'an invalid account',
      '{"version":1,"favourites":[{"username":"bad-name"}]}',
    ],
    [
      'case-insensitive duplicates',
      '{"version":1,"favourites":[{"username":"Alice"},{"username":"alice"}]}',
    ],
    [
      'an HTML-like username',
      '{"version":1,"favourites":[{"username":"<img_src=x>"}]}',
    ],
    [
      'an untrusted avatar host',
      '{"version":1,"favourites":[{"username":"alice","avatarUrl":"https://tracker.example/a.jpg"}]}',
    ],
  ])('rejects %s and preserves the previous stored state', async (_, input) => {
    await repository.add('existing');
    const previousValue = structuredClone(storage.value);
    const previousWrites = storage.setCalls;

    await expect(repository.import(input)).rejects.toBeInstanceOf(
      InvalidFavouritesStateError,
    );
    expect(storage.value).toEqual(previousValue);
    expect(storage.setCalls).toBe(previousWrites);
  });

  it('does not silently replace malformed stored state', async () => {
    storage.value = { version: 1, favourites: 'corrupt' };
    await expect(repository.get()).rejects.toBeInstanceOf(
      InvalidFavouritesStateError,
    );
  });

  it('rejects invalid usernames before writing', async () => {
    await expect(repository.add('bad-name')).rejects.toBeInstanceOf(TypeError);
    expect(storage.setCalls).toBe(0);
  });

  it('stores validated HTTPS avatar URLs and rejects unsafe ones', async () => {
    await expect(
      repository.add('alice', {
        avatarUrl: 'https://scontent.cdninstagram.com/avatar.jpg',
      }),
    ).resolves.toEqual({
      version: 1,
      favourites: [
        {
          username: 'alice',
          avatarUrl: 'https://scontent.cdninstagram.com/avatar.jpg',
        },
      ],
      collapsed: false,
    });
    await expect(
      repository.add('bob', {
        avatarUrl: 'http://images.example/avatar.jpg',
      }),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      repository.add('bob', {
        avatarUrl: 'https://tracker.example/avatar.jpg',
      }),
    ).rejects.toBeInstanceOf(TypeError);
  });

  it('persists collapsed state without changing the favourites', async () => {
    await repository.add('alice');
    await expect(repository.setCollapsed(true)).resolves.toEqual({
      version: 1,
      favourites: [{ username: 'alice' }],
      collapsed: true,
    });
    await expect(repository.get()).resolves.toEqual({
      version: 1,
      favourites: [{ username: 'alice' }],
      collapsed: true,
    });
  });

  it('enriches an existing favourite without changing its order', async () => {
    await repository.add('alice');
    await repository.add('bob');
    await expect(
      repository.updateMetadata('alice', {
        avatarUrl: 'https://scontent.cdninstagram.com/alice.jpg',
        displayName: 'Alice Example',
      }),
    ).resolves.toEqual({
      version: 1,
      favourites: [
        {
          username: 'alice',
          avatarUrl: 'https://scontent.cdninstagram.com/alice.jpg',
          displayName: 'Alice Example',
        },
        { username: 'bob' },
      ],
      collapsed: false,
    });
    const writes = storage.setCalls;
    await repository.updateMetadata('alice', {
      avatarUrl: 'https://scontent.cdninstagram.com/alice.jpg',
    });
    expect(storage.setCalls).toBe(writes);
  });

  it('rejects oversized imports before parsing or writing', async () => {
    await repository.add('existing');
    const previousValue = structuredClone(storage.value);
    await expect(repository.import(' '.repeat(MAX_IMPORT_LENGTH + 1))).rejects.toBeInstanceOf(
      InvalidFavouritesStateError,
    );
    expect(storage.value).toEqual(previousValue);
  });

  it('rejects imports with an excessive number of accounts', async () => {
    const favourites = Array.from({ length: 501 }, (_, index) => ({
      username: `user${String(index)}`,
    }));
    await expect(
      repository.import(JSON.stringify({ version: 1, favourites })),
    ).rejects.toBeInstanceOf(InvalidFavouritesStateError);
    expect(storage.setCalls).toBe(0);
  });

  it('refuses to add beyond the limit but still accepts existing names', async () => {
    storage.value = fullState(MAX_FAVOURITES);
    await expect(repository.add('one_more')).rejects.toBeInstanceOf(
      FavouritesLimitError,
    );
    await expect(repository.add('user0')).resolves.toEqual(storage.value);
    expect(storage.setCalls).toBe(0);
  });

  it('can read, export, and trim a stored list that is over the limit', async () => {
    storage.value = fullState(MAX_FAVOURITES + 1);
    await expect(repository.export()).resolves.toContain('user500');
    const trimmed = await repository.remove('user0');
    expect(trimmed.favourites).toHaveLength(MAX_FAVOURITES);
  });

  it('exports unreadable stored data verbatim', async () => {
    storage.value = { version: 99, favourites: 'unknown' };
    await expect(repository.export()).rejects.toThrow();
    expect(JSON.parse(await repository.exportRaw())).toEqual(storage.value);
  });
});

function fullState(count: number) {
  return {
    version: 1,
    collapsed: false,
    favourites: Array.from({ length: count }, (_, index) => ({
      username: `user${String(index)}`,
    })),
  };
}

describe('normaliseUsername', () => {
  it('trims and lowercases a username', () => {
    expect(normaliseUsername('  User.Name_1 ')).toBe('user.name_1');
  });
});

describe('Chrome storage adapter', () => {
  it('maps the storage area API to scalar get and set operations', async () => {
    const area = {
      get: vi.fn(() =>
        Promise.resolve({ [FAVOURITES_STORAGE_KEY]: { version: 1 } }),
      ),
      set: vi.fn(() => Promise.resolve()),
    };
    const adapter = createChromeStorageAdapter(area);

    await expect(adapter.get(FAVOURITES_STORAGE_KEY)).resolves.toEqual({
      version: 1,
    });
    await adapter.set(FAVOURITES_STORAGE_KEY, { version: 1 });

    expect(area.get).toHaveBeenCalledWith(FAVOURITES_STORAGE_KEY);
    expect(area.set).toHaveBeenCalledWith({
      [FAVOURITES_STORAGE_KEY]: { version: 1 },
    });
  });
});
