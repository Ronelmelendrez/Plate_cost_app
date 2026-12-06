const revisions = new WeakMap<object, Map<DatabaseCacheScope, number>>();

export type DatabaseCacheScope = 'workspace' | 'monthly';

interface DatabaseClientHolder {
  $client: object;
}

interface CacheEntry<T> {
  revision: number;
  promise?: Promise<T>;
  hasValue: boolean;
  value?: T;
}

function getRevision(client: object, scope: DatabaseCacheScope) {
  return revisions.get(client)?.get(scope) ?? 0;
}

export function getDatabaseCacheRevision(
  database: DatabaseClientHolder,
  scope: DatabaseCacheScope = 'workspace',
) {
  return getRevision(database.$client, scope);
}

export function invalidateDatabaseCache(
  database: DatabaseClientHolder,
  scope: DatabaseCacheScope = 'workspace',
) {
  const client = database.$client;
  const clientRevisions = revisions.get(client) ?? new Map<DatabaseCacheScope, number>();
  clientRevisions.set(scope, getRevision(client, scope) + 1);
  revisions.set(client, clientRevisions);
}

export function invalidateAllDatabaseCaches(database: DatabaseClientHolder) {
  invalidateDatabaseCache(database, 'workspace');
  invalidateDatabaseCache(database, 'monthly');
}

export function createDatabaseRevisionCache<T>(
  scope: DatabaseCacheScope = 'workspace',
) {
  const entries = new WeakMap<object, CacheEntry<T>>();

  function get(
    database: DatabaseClientHolder,
    load: () => Promise<T>,
  ): Promise<T> {
    const client = database.$client;
    const revision = getDatabaseCacheRevision(database, scope);
    const cached = entries.get(client);
    if (cached?.revision === revision && cached.promise) {
      return cached.promise;
    }

    const entry: CacheEntry<T> = { revision, hasValue: false };
    const promise = Promise.resolve()
      .then(load)
      .then((value) => {
        if (getDatabaseCacheRevision(database, scope) !== revision) {
          return get(database, load);
        }
        entry.value = value;
        entry.hasValue = true;
        return value;
      });
    entry.promise = promise;
    entries.set(client, entry);
    void promise.catch(() => {
      if (entries.get(client) === entry) {
        entries.delete(client);
      }
    });
    return promise;
  }

  function peek(database: DatabaseClientHolder) {
    const entry = entries.get(database.$client);
    return entry?.revision === getDatabaseCacheRevision(database, scope) &&
      entry.hasValue
      ? entry.value
      : undefined;
  }

  return { get, peek };
}
