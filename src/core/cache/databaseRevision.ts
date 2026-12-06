const revisions = new WeakMap<object, number>();

interface DatabaseClientHolder {
  $client: object;
}

interface CacheEntry<T> {
  revision: number;
  promise: Promise<T>;
}

export function getDatabaseCacheRevision(database: DatabaseClientHolder) {
  return revisions.get(database.$client) ?? 0;
}

export function invalidateDatabaseCache(database: DatabaseClientHolder) {
  const client = database.$client;
  revisions.set(client, (revisions.get(client) ?? 0) + 1);
}

export function createDatabaseRevisionCache<T>() {
  const entries = new WeakMap<object, CacheEntry<T>>();

  function get(
    database: DatabaseClientHolder,
    load: () => Promise<T>,
  ): Promise<T> {
    const client = database.$client;
    const revision = getDatabaseCacheRevision(database);
    const cached = entries.get(client);
    if (cached?.revision === revision) {
      return cached.promise;
    }

    const entry: CacheEntry<T> = {
      revision,
      promise: Promise.resolve()
        .then(load)
        .then((value) =>
          getDatabaseCacheRevision(database) === revision
            ? value
            : get(database, load),
        ),
    };
    entries.set(client, entry);
    void entry.promise.catch(() => {
      if (entries.get(client) === entry) {
        entries.delete(client);
      }
    });
    return entry.promise;
  }

  return { get };
}
