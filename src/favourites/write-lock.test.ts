import { describe, expect, it, vi } from 'vitest';

import { FavouritesRepository } from './repository';
import type { FavouritesStorage } from './storage';
import { createCrossTabWriteLock, createWriteQueue } from './write-lock';

function slowStorage(): FavouritesStorage {
  let value: unknown;
  const pause = () => new Promise((resolve) => setTimeout(resolve, 1));
  return {
    async get() {
      await pause();
      return structuredClone(value);
    },
    async set(_key, next) {
      await pause();
      value = structuredClone(next);
    },
  };
}

function fakeLockManager() {
  const queue = createWriteQueue();
  const request = vi.fn((_name: string, operation: () => Promise<unknown>) =>
    queue(operation),
  );
  return { request, locks: { request } as unknown as LockManager };
}

describe('write locking', () => {
  it('keeps every change when operations overlap', async () => {
    const repository = new FavouritesRepository(slowStorage());
    await Promise.all([
      repository.add('alice'),
      repository.add('bob'),
      repository.setCollapsed(true),
      repository.remove('alice'),
      repository.add('carol'),
    ]);
    await expect(repository.get()).resolves.toEqual({
      version: 1,
      collapsed: true,
      favourites: [{ username: 'bob' }, { username: 'carol' }],
    });
  });

  it('keeps changes made by two tabs sharing a lock manager', async () => {
    const storage = slowStorage();
    const { locks, request } = fakeLockManager();
    const first = new FavouritesRepository(storage, createCrossTabWriteLock(locks));
    const second = new FavouritesRepository(storage, createCrossTabWriteLock(locks));
    await Promise.all([first.add('alice'), second.add('bob')]);
    expect((await first.get()).favourites).toHaveLength(2);
    expect(new Set(request.mock.calls.map(([name]) => name)).size).toBe(1);
  });

  it('continues after a failed operation', async () => {
    const lock = createCrossTabWriteLock(undefined);
    const failed = lock(() => Promise.reject(new Error('nope')));
    const next = lock(() => Promise.resolve('ok'));
    await expect(failed).rejects.toThrow('nope');
    await expect(next).resolves.toBe('ok');
  });
});
