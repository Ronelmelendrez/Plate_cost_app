import { eq } from 'drizzle-orm';

import {
  invalidateAllDatabaseCaches,
  invalidateDatabaseCache,
} from '@core/cache/databaseRevision';
import type { AppDatabase } from '@core/db/client';
import {
  channels,
  expenses,
  globalSettings,
  ingredientPriceHistory,
  ingredients,
  packagingItems,
  recipeChannelPrices,
  recipeItems,
  recipePackaging,
  recipePackagingChannels,
  recipes,
  salesPlan,
  unitConversions,
} from '@core/db/schema';

import type { BackupV2 } from '../domain/backupFormat';
import { omitLocalRecipeImages } from '../domain/backupRecipe';
import { BACKUP_REMINDER_INTERVAL_MS } from '../domain/backupReminder';

export interface BackupMergeResult {
  addedCount: number;
}

export async function createBackup(database: AppDatabase): Promise<BackupV2> {
  return database.transaction(async (transaction) => {
    const ingredientRows = await transaction.select().from(ingredients);
    const conversionRows = await transaction.select().from(unitConversions);
    const historyRows = await transaction.select().from(ingredientPriceHistory);
    const recipeRows = await transaction.select().from(recipes);
    const recipeItemRows = await transaction.select().from(recipeItems);
    const packagingRows = await transaction.select().from(packagingItems);
    const recipePackagingRows = await transaction.select().from(recipePackaging);
    const recipePackagingChannelRows = await transaction.select().from(recipePackagingChannels);
    const settingsRows = await transaction.select().from(globalSettings);
    const channelRows = await transaction.select().from(channels);
    const priceRows = await transaction.select().from(recipeChannelPrices);
    const expenseRows = await transaction.select().from(expenses);
    const salesPlanRows = await transaction.select().from(salesPlan);
    const settings = settingsRows[0];
    if (!settings) {
      throw new Error('Global settings are missing; backup could not be created.');
    }

    return {
      format: 'platecost-backup',
      schema_version: 3,
      exported_at: new Date().toISOString(),
      tables: {
        ingredients: ingredientRows,
        unit_conversions: conversionRows,
        ingredient_price_history: historyRows,
        recipes: omitLocalRecipeImages(recipeRows),
        recipe_items: recipeItemRows,
        packaging_items: packagingRows,
        recipe_packaging: recipePackagingRows,
        recipe_packaging_channels: recipePackagingChannelRows,
        global_settings: {
          id: 1,
          locale: settings.locale,
          app_language: settings.appLanguage,
          currency_code: settings.currencyCode,
          unit_system: settings.unitSystem,
          cup_ml: settings.cupMl,
          tablespoon_ml: settings.tablespoonMl,
          prices_include_tax: settings.pricesIncludeTax,
          tax_pct: settings.taxPct,
          waste_pct: settings.wastePct,
          target_margin_pct: settings.targetMarginPct,
          days_open_per_month: settings.daysOpenPerMonth,
          target_monthly_profit_minor: settings.targetMonthlyProfitMinor,
          fees_on_tax_included_price: settings.feesOnTaxIncludedPrice,
          rounding_rule: settings.roundingRule,
          is_initialized: settings.isInitialized,
        },
        channels: channelRows,
        recipe_channel_prices: priceRows,
        expenses: expenseRows,
        sales_plan: salesPlanRows,
      },
    };
  });
}

export async function mergeBackup(
  database: AppDatabase,
  backup: BackupV2,
): Promise<BackupMergeResult> {
  invalidateAllDatabaseCaches(database);
  const result = await database.transaction(async (transaction) => {
    const insertedIngredients = backup.tables.ingredients.length
      ? await transaction
          .insert(ingredients)
          .values(backup.tables.ingredients)
          .onConflictDoNothing()
          .returning({ id: ingredients.id })
      : [];
    const insertedRecipes = backup.tables.recipes.length
      ? await transaction
          .insert(recipes)
          .values(backup.tables.recipes)
          .onConflictDoNothing()
          .returning({ id: recipes.id })
      : [];
    const insertedPackaging = backup.tables.packaging_items.length
      ? await transaction
          .insert(packagingItems)
          .values(backup.tables.packaging_items)
          .onConflictDoNothing()
          .returning({ id: packagingItems.id })
      : [];
    const insertedChannels = backup.tables.channels.length
      ? await transaction
          .insert(channels)
          .values(backup.tables.channels)
          .onConflictDoNothing()
          .returning({ id: channels.id })
      : [];
    const insertedSettings = await transaction
      .insert(globalSettings)
      .values({
        id: backup.tables.global_settings.id,
        locale: backup.tables.global_settings.locale,
        appLanguage: backup.tables.global_settings.app_language,
        currencyCode: backup.tables.global_settings.currency_code,
        unitSystem: backup.tables.global_settings.unit_system,
        cupMl: backup.tables.global_settings.cup_ml,
        tablespoonMl: backup.tables.global_settings.tablespoon_ml,
        pricesIncludeTax: backup.tables.global_settings.prices_include_tax,
        taxPct: backup.tables.global_settings.tax_pct,
        wastePct: backup.tables.global_settings.waste_pct,
        targetMarginPct: backup.tables.global_settings.target_margin_pct,
        daysOpenPerMonth: backup.tables.global_settings.days_open_per_month,
        targetMonthlyProfitMinor: backup.tables.global_settings.target_monthly_profit_minor,
        feesOnTaxIncludedPrice: backup.tables.global_settings.fees_on_tax_included_price,
        roundingRule: backup.tables.global_settings.rounding_rule,
        isInitialized: backup.tables.global_settings.is_initialized,
      })
      .onConflictDoNothing()
      .returning({ id: globalSettings.id });
    const newIngredientIds = new Set(insertedIngredients.map((row) => row.id));
    const newRecipeIds = new Set(insertedRecipes.map((row) => row.id));
    const recipePackagingToAdd = backup.tables.recipe_packaging.filter((row) =>
      newRecipeIds.has(row.recipeId),
    );
    const insertedRecipePackaging = recipePackagingToAdd.length
      ? await transaction
          .insert(recipePackaging)
          .values(recipePackagingToAdd)
          .onConflictDoNothing()
          .returning({ id: recipePackaging.id })
      : [];
    const conversionsToAdd = backup.tables.unit_conversions.filter((row) =>
      newIngredientIds.has(row.ingredientId),
    );
    const recipeItemsToAdd = backup.tables.recipe_items.filter((row) =>
      newRecipeIds.has(row.recipeId),
    );
    const recipePricesToAdd = backup.tables.recipe_channel_prices.filter((row) =>
      newRecipeIds.has(row.recipeId),
    );
    const newRecipePackagingIds = new Set(insertedRecipePackaging.map((row) => row.id));
    const expenseRowsToAdd = backup.tables.expenses;
    const salesPlanRowsToAdd = backup.tables.sales_plan.filter(
      (row) =>
        newRecipeIds.has(row.recipeId) &&
        backup.tables.channels.some((channel) => channel.id === row.channelId),
    );
    const recipePackagingChannelsToAdd = backup.tables.recipe_packaging_channels.filter((row) =>
      newRecipePackagingIds.has(row.recipePackagingId),
    );
    const insertedConversions = conversionsToAdd.length
      ? await transaction
          .insert(unitConversions)
          .values(conversionsToAdd)
          .onConflictDoNothing()
          .returning({ id: unitConversions.id })
      : [];
    const insertedHistory = backup.tables.ingredient_price_history.length
      ? await transaction
          .insert(ingredientPriceHistory)
          .values(backup.tables.ingredient_price_history)
          .onConflictDoNothing()
          .returning({ id: ingredientPriceHistory.id })
      : [];
    const insertedRecipeItems = recipeItemsToAdd.length
      ? await transaction
          .insert(recipeItems)
          .values(recipeItemsToAdd)
          .onConflictDoNothing()
          .returning({ id: recipeItems.id })
      : [];
    const insertedPrices = recipePricesToAdd.length
      ? await transaction
          .insert(recipeChannelPrices)
          .values(recipePricesToAdd)
          .onConflictDoNothing()
          .returning({ id: recipeChannelPrices.id })
      : [];
    const insertedRecipePackagingChannels = recipePackagingChannelsToAdd.length
      ? await transaction
          .insert(recipePackagingChannels)
          .values(recipePackagingChannelsToAdd)
          .onConflictDoNothing()
          .returning({ recipePackagingId: recipePackagingChannels.recipePackagingId })
      : [];
    const insertedExpenses = expenseRowsToAdd.length
      ? await transaction
          .insert(expenses)
          .values(expenseRowsToAdd)
          .onConflictDoNothing()
          .returning({ id: expenses.id })
      : [];
    const insertedSalesPlan = salesPlanRowsToAdd.length
      ? await transaction
          .insert(salesPlan)
          .values(salesPlanRowsToAdd)
          .onConflictDoNothing()
          .returning({ id: salesPlan.id })
      : [];

    if (insertedRecipes.length > 0) {
      const [updatedSettings] = await transaction
        .update(globalSettings)
        .set({ onboardingCompleted: true })
        .where(eq(globalSettings.id, 1))
        .returning({ id: globalSettings.id });
      if (!updatedSettings) {
        throw new Error('Onboarding status could not be updated after backup restore.');
      }
    }

    return {
      addedCount:
        insertedIngredients.length +
        insertedRecipes.length +
        insertedPackaging.length +
        insertedChannels.length +
        insertedSettings.length +
        insertedConversions.length +
        insertedHistory.length +
        insertedRecipeItems.length +
        insertedPrices.length +
        insertedRecipePackaging.length +
        insertedRecipePackagingChannels.length +
        insertedExpenses.length +
        insertedSalesPlan.length,
    };
  });
  if (result.addedCount > 0) {
    invalidateAllDatabaseCaches(database);
  }
  return result;
}

export async function recordBackupExport(database: AppDatabase) {
  const lastBackupAt = new Date().toISOString();
  invalidateDatabaseCache(database);
  const [updatedSettings] = await database
    .update(globalSettings)
    .set({ lastBackupAt, backupReminderSnoozedUntil: null })
    .where(eq(globalSettings.id, 1))
    .returning({ id: globalSettings.id });
  if (!updatedSettings) {
    throw new Error('Backup time could not be saved because global settings are missing.');
  }
  invalidateDatabaseCache(database);
  return lastBackupAt;
}

export async function snoozeBackupReminder(database: AppDatabase) {
  const backupReminderSnoozedUntil = new Date(
    Date.now() + BACKUP_REMINDER_INTERVAL_MS,
  ).toISOString();
  invalidateDatabaseCache(database);
  const [updatedSettings] = await database
    .update(globalSettings)
    .set({ backupReminderSnoozedUntil })
    .where(eq(globalSettings.id, 1))
    .returning({ id: globalSettings.id });
  if (!updatedSettings) {
    throw new Error('Backup reminder could not be snoozed because global settings are missing.');
  }
  invalidateDatabaseCache(database);
  return backupReminderSnoozedUntil;
}
