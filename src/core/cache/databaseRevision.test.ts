import { describe, expect, it } from 'vitest';

import {
  createDatabaseRevisionCache,
  getDatabaseCacheRevision,
  invalidateDatabaseCache,
} from './databaseRevision';

describe('database cache revision', () => {
  it('shares revisions across wrappers for the same SQLite client', () => {
    const client = {};
    const firstWrapper = { $client: client };
    const secondWrapper = { $client: client };

    expect(getDatabaseCacheRevision(firstWrapper)).toBe(0);

    invalidateDatabaseCache(firstWrapper);

    expect(getDatabaseCacheRevision(secondWrapper)).toBe(1);
  });

  it('keeps revisions isolated between SQLite clients', () => {
    const firstDatabase = { $client: {} };
    const secondDatabase = { $client: {} };

    invalidateDatabaseCache(firstDatabase);

    expect(getDatabaseCacheRevision(firstDatabase)).toBe(1);
    expect(getDatabaseCacheRevision(secondDatabase)).toBe(0);
  });

  it('reuses cached results and reloads after invalidation', async () => {
    const cache = createDatabaseRevisionCache<number>();
    const client = {};
    const firstWrapper = { $client: client };
    const secondWrapper = { $client: client };
    let loadCount = 0;
    const load = async () => ++loadCount;

    await expect(cache.get(firstWrapper, load)).resolves.toBe(1);
    await expect(cache.get(secondWrapper, load)).resolves.toBe(1);
    expect(cache.peek(secondWrapper)).toBe(1);

    invalidateDatabaseCache(firstWrapper);

    expect(cache.peek(secondWrapper)).toBeUndefined();
    await expect(cache.get(secondWrapper, load)).resolves.toBe(2);
    expect(loadCount).toBe(2);
  });

  it('keeps independently scoped caches valid when another scope changes', async () => {
    const cache = createDatabaseRevisionCache<number>('monthly');
    const database = { $client: {} };

    await expect(cache.get(database, async () => 10)).resolves.toBe(10);
    invalidateDatabaseCache(database);
    expect(cache.peek(database)).toBe(10);

    invalidateDatabaseCache(database, 'monthly');
    expect(cache.peek(database)).toBeUndefined();
  });

  it('does not cache failed loads', async () => {
    const cache = createDatabaseRevisionCache<number>();
    const database = { $client: {} };
    let fail = true;
    let loadCount = 0;
    const load = async () => {
      loadCount += 1;
      if (fail) {
        fail = false;
        throw new Error('read failed');
      }
      return 7;
    };

    await expect(cache.get(database, load)).rejects.toThrow('read failed');
    await expect(cache.get(database, load)).resolves.toBe(7);
    expect(loadCount).toBe(2);
  });
});
