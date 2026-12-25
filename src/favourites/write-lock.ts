export type WriteLock = <T>(operation: () => Promise<T>) => Promise<T>;

const WRITE_LOCK_NAME = 'marinogram-favourites-write';

/** Serialises operations within this content script. */
export function createWriteQueue(): WriteLock {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(operation: () => Promise<T>): Promise<T> => {
    const result = tail.then(operation);
    // A failed operation must not block the ones queued behind it.
    tail = result.catch(() => undefined);
    return result;
  };
}

/** Serialises operations across every Instagram tab, where Web Locks exist. */
export function createCrossTabWriteLock(
  locks: Pick<LockManager, 'request'> | undefined,
): WriteLock {
  const queue = createWriteQueue();
  if (locks === undefined) return queue;
  return <T>(operation: () => Promise<T>): Promise<T> =>
    queue(async () => await locks.request(WRITE_LOCK_NAME, operation));
}
