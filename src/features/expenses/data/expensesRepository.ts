import { asc, eq } from 'drizzle-orm';

import { invalidateDatabaseCache } from '@core/cache/databaseRevision';
import type { AppDatabase } from '@core/db/client';
import { expenses } from '@core/db/schema';
import type { ExpenseFrequency } from '@core/costing/monthlyBreakEven';

export type Expense = typeof expenses.$inferSelect;

export interface ExpenseDraft {
  id?: string;
  name: string;
  category: string;
  amountMinor: number;
  frequency: ExpenseFrequency;
  lifeMonths: number | null;
}

export async function listExpenses(database: AppDatabase) {
  return database.select().from(expenses).orderBy(asc(expenses.name));
}

export async function saveExpense(database: AppDatabase, draft: ExpenseDraft) {
  if (
    !draft.name.trim() ||
    !draft.category.trim() ||
    !Number.isSafeInteger(draft.amountMinor) ||
    draft.amountMinor < 0 ||
    (draft.frequency === 'equipment' &&
      (!Number.isInteger(draft.lifeMonths) || (draft.lifeMonths ?? 0) < 1))
  ) {
    throw new Error('Expense details are invalid.');
  }
  const values = {
    name: draft.name.trim(),
    category: draft.category.trim(),
    amountMinor: draft.amountMinor,
    frequency: draft.frequency,
    lifeMonths: draft.frequency === 'equipment' ? draft.lifeMonths : null,
    isActive: true,
  };
  if (draft.id) {
    invalidateDatabaseCache(database, 'monthly');
    const [updated] = await database
      .update(expenses)
      .set(values)
      .where(eq(expenses.id, draft.id))
      .returning({ id: expenses.id });
    if (!updated) {
      throw new Error('This expense no longer exists.');
    }
    invalidateDatabaseCache(database, 'monthly');
    return updated.id;
  }
  invalidateDatabaseCache(database, 'monthly');
  const [created] = await database.insert(expenses).values(values).returning({ id: expenses.id });
  if (!created) {
    throw new Error('The expense could not be saved.');
  }
  invalidateDatabaseCache(database, 'monthly');
  return created.id;
}

export async function deleteExpense(database: AppDatabase, expenseId: string) {
  invalidateDatabaseCache(database, 'monthly');
  const [deleted] = await database
    .delete(expenses)
    .where(eq(expenses.id, expenseId))
    .returning({ id: expenses.id });
  if (!deleted) {
    throw new Error('This expense no longer exists.');
  }
  invalidateDatabaseCache(database, 'monthly');
}
