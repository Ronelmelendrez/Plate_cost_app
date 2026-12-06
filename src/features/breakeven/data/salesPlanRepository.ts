import { and, eq } from 'drizzle-orm';

import { invalidateDatabaseCache } from '@core/cache/databaseRevision';
import type { AppDatabase } from '@core/db/client';
import { globalSettings, salesPlan } from '@core/db/schema';

export async function listSalesPlan(database: AppDatabase, channelId: string) {
  return database.select().from(salesPlan).where(eq(salesPlan.channelId, channelId));
}

export async function listAllSalesPlan(database: AppDatabase) {
  return database.select().from(salesPlan);
}

export async function saveDishSalesPlan(
  database: AppDatabase,
  recipeId: string,
  channelId: string,
  sharePct: string | null,
  expectedPlatesPerMonth: number | null,
) {
  if (
    (sharePct !== null && (!Number.isFinite(Number(sharePct)) || Number(sharePct) < 0 || Number(sharePct) > 100)) ||
    (expectedPlatesPerMonth !== null &&
      (!Number.isSafeInteger(expectedPlatesPerMonth) || expectedPlatesPerMonth < 0))
  ) {
    throw new Error('Sales plan values are invalid.');
  }

  const where = and(eq(salesPlan.recipeId, recipeId), eq(salesPlan.channelId, channelId));
  const [existing] = await database.select({ id: salesPlan.id }).from(salesPlan).where(where).limit(1);
  if (sharePct === null && expectedPlatesPerMonth === null) {
    if (existing) {
      invalidateDatabaseCache(database, 'monthly');
      await database.delete(salesPlan).where(where);
      invalidateDatabaseCache(database, 'monthly');
    }
    return;
  }

  invalidateDatabaseCache(database, 'monthly');
  if (existing) {
    await database
      .update(salesPlan)
      .set({ sharePct, expectedPlatesPerMonth })
      .where(where);
  } else {
    await database.insert(salesPlan).values({
      recipeId,
      channelId,
      sharePct,
      expectedPlatesPerMonth,
    });
  }
  invalidateDatabaseCache(database, 'monthly');
}

export async function saveMonthlySettings(
  database: AppDatabase,
  daysOpenPerMonth: number,
  targetMonthlyProfitMinor: number,
) {
  if (
    !Number.isInteger(daysOpenPerMonth) ||
    daysOpenPerMonth < 1 ||
    daysOpenPerMonth > 31 ||
    !Number.isSafeInteger(targetMonthlyProfitMinor) ||
    targetMonthlyProfitMinor < 0
  ) {
    throw new Error('Monthly settings are invalid.');
  }
  invalidateDatabaseCache(database);
  invalidateDatabaseCache(database, 'monthly');
  const [updated] = await database
    .update(globalSettings)
    .set({ daysOpenPerMonth, targetMonthlyProfitMinor })
    .where(eq(globalSettings.id, 1))
    .returning({ id: globalSettings.id });
  if (!updated) {
    throw new Error('Monthly settings could not be saved.');
  }
  invalidateDatabaseCache(database);
  invalidateDatabaseCache(database, 'monthly');
}
