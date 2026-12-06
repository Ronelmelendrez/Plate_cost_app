import { Decimal } from 'decimal.js';
import Slider from '@react-native-community/slider';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import { createDatabaseRevisionCache } from '@core/cache/databaseRevision';
import {
  breakEven,
  monthlyFixedCosts,
  platesPerExpense,
  type ContributionInput,
  type ExpenseFrequency,
} from '@core/costing/monthlyBreakEven';
import {
  currencyFractionDigits,
  formatCurrency,
  formatDecimalInput,
  parseDecimal,
  parseFormattedDecimalInput,
  toMinorUnits,
} from '@core/costing/money';
import { createDrizzleClient, type AppDatabase } from '@core/db/client';
import { globalSettings, salesPlan as salesPlanTable } from '@core/db/schema';
import { sharePdfFile, SharingUnavailableError } from '@features/backup';
import { deleteExpense, listExpenses, saveExpense, type Expense, type ExpenseDraft } from '@features/expenses';
import { getRecipeWorkspace } from '@features/recipes';
import { Colors, HERO_BOTTOM } from '@shared/theme';
import { BottomSheet, Button, SkeletonBlock, TextField } from '@shared/ui';
import { eq } from 'drizzle-orm';

import { calculateBreakEvenDishContribution } from '../domain/calculateBreakEvenDishContribution';
import {
  listAllSalesPlan,
  saveDishSalesPlan,
  saveMonthlySettings,
} from '../data/salesPlanRepository';

type RecipeWorkspace = Awaited<ReturnType<typeof getRecipeWorkspace>>;

type MonthlyData = {
  expenses: Expense[];
  settings: Pick<
    typeof globalSettings.$inferSelect,
    'daysOpenPerMonth' | 'targetMonthlyProfitMinor' | 'currencyCode' | 'locale'
  >;
  salesPlan: (typeof salesPlanTable.$inferSelect)[];
};

async function loadMonthlyData(database: AppDatabase): Promise<MonthlyData> {
  const [expenseRows, settingsRows, salesPlan] = await Promise.all([
    listExpenses(database),
    database
      .select({
        daysOpenPerMonth: globalSettings.daysOpenPerMonth,
        targetMonthlyProfitMinor: globalSettings.targetMonthlyProfitMinor,
        currencyCode: globalSettings.currencyCode,
        locale: globalSettings.locale,
      })
      .from(globalSettings)
      .where(eq(globalSettings.id, 1))
      .limit(1),
    listAllSalesPlan(database),
  ]);
  const settings = settingsRows[0];
  if (!settings) {
    throw new Error('Monthly settings are missing.');
  }
  return {
    expenses: expenseRows.filter((expense) => expense.isActive),
    settings,
    salesPlan,
  };
}

const monthlyDataCache = createDatabaseRevisionCache<MonthlyData>('monthly');

type ChannelReport = {
  channelId: string;
  channelName: string;
  totalPlates: number | null;
  averageContribution: Decimal;
  expensePlates: { expenseId: string; plates: number | null }[];
  dishContributions: ContributionInput[];
  allDishContributions: ContributionInput[];
  missingPrices: number;
  invalidUnitDishes: { recipeId: string; name: string }[];
  excludedDishes: string[];
  expectedPlates: number;
  expectedProfit: Decimal | null;
  assumesEqualSales: boolean;
};

const STARTER_CATEGORIES = [
  'rent',
  'electricity',
  'water',
  'gas',
  'internet',
  'staffWages',
  'ownersPay',
  'loanPayment',
  'equipment',
  'marketing',
  'licenses',
  'other',
] as const;

const FREQUENCIES: ExpenseFrequency[] = [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
  'equipment',
];

function minorToAmount(amountMinor: number, fractionDigits: number) {
  return new Decimal(amountMinor).div(new Decimal(10).pow(fractionDigits)).toString();
}

function formatTargetProfitInput(settings: MonthlyData['settings']) {
  const amount = minorToAmount(
    settings.targetMonthlyProfitMinor,
    currencyFractionDigits(settings.currencyCode, settings.locale),
  );
  return formatDecimalInput(amount, settings.locale);
}

function expenseMonthlyAmount(expense: Expense, fractionDigits: number, daysOpen: number) {
  const amount = new Decimal(minorToAmount(expense.amountMinor, fractionDigits));
  return monthlyFixedCosts(
    [{
      id: expense.id,
      name: expense.name,
      amount: amount.toString(),
      frequency: expense.frequency,
      lifeMonths: expense.lifeMonths,
    }],
    daysOpen,
  );
}

function expenseTemplates(t: (key: string) => string) {
  return STARTER_CATEGORIES.map((category) => ({
    category,
    name: t(`breakeven.categories.${category}`),
  }));
}

function MonthlyBreakEvenSkeleton({ label }: { label: string }) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      className="flex-1 bg-bg">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          gap: 14,
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: 28,
        }}>
        <View className="gap-3 rounded-3xl border border-line bg-surface p-4">
          <SkeletonBlock className="h-5 w-1/2 rounded-full" />
          {[0, 1].map((field) => (
            <View key={field} className="gap-2">
              <SkeletonBlock className="h-3 w-1/3 rounded-full" />
              <SkeletonBlock className="h-12 w-full rounded-xl" />
            </View>
          ))}
        </View>
        <View className="gap-3 rounded-3xl border border-line bg-surface p-4">
          <SkeletonBlock className="h-5 w-2/5 rounded-full" />
          <SkeletonBlock className="h-3 w-3/4 rounded-full" />
          {[0, 1, 2].map((row) => (
            <View
              key={row}
              className="min-h-12 flex-row items-center justify-between gap-3 border-t border-line pt-2">
              <SkeletonBlock className="h-4 w-2/5 rounded-full" />
              <SkeletonBlock className="h-4 w-1/4 rounded-full" />
            </View>
          ))}
        </View>
        <View className="gap-4 rounded-3xl border border-line bg-surface p-4">
          <SkeletonBlock className="h-5 w-1/2 rounded-full" />
          <SkeletonBlock className="h-10 w-1/3 rounded-full" />
          {[0, 1, 2].map((row) => (
            <View
              key={row}
              className="flex-row items-center justify-between gap-3 border-t border-line pt-3">
              <SkeletonBlock className="h-4 w-1/2 rounded-full" />
              <SkeletonBlock className="h-4 w-1/4 rounded-full" />
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

export function MonthlyBreakEvenPanel({ workspace }: { workspace: RecipeWorkspace }) {
  const sqlite = useSQLiteContext();
  const database = useMemo(() => createDrizzleClient(sqlite), [sqlite]);
  const { t } = useTranslation();
  const initialData = monthlyDataCache.peek(database);
  const initialDaysOpen = initialData
    ? String(initialData.settings.daysOpenPerMonth)
    : '26';
  const initialTargetProfit = initialData
    ? formatTargetProfitInput(initialData.settings)
    : '0';
  const [expenses, setExpenses] = useState<Expense[]>(initialData?.expenses ?? []);
  const [salesPlan, setSalesPlan] = useState<(typeof salesPlanTable.$inferSelect)[]>(
    initialData?.salesPlan ?? [],
  );
  const [daysOpen, setDaysOpen] = useState(initialDaysOpen);
  const [targetProfit, setTargetProfit] = useState(initialTargetProfit);
  const [savedDaysOpen, setSavedDaysOpen] = useState(initialDaysOpen);
  const [savedTargetProfit, setSavedTargetProfit] = useState(initialTargetProfit);
  const [isLoading, setIsLoading] = useState(!initialData);
  const [hasLoaded, setHasLoaded] = useState(Boolean(initialData));
  const [expenseAmount, setExpenseAmount] = useState('');
  const [shareDraft, setShareDraft] = useState<Record<string, string>>({});
  const [expectedSalesDraft, setExpectedSalesDraft] = useState<Record<string, string>>({});
  const [utilityIncreasePct, setUtilityIncreasePct] = useState(0);
  const [priceIncrease, setPriceIncrease] = useState(0);
  const [activeChannel, setActiveChannel] = useState('');
  const [editingExpense, setEditingExpense] = useState<ExpenseDraft>();
  const [isExpenseSheetOpen, setExpenseSheetOpen] = useState(false);
  const [error, setError] = useState('');
  const [pdfError, setPdfError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isSettingsSaved, setIsSettingsSaved] = useState(false);

  const loadData = useCallback(async () => {
    if (!monthlyDataCache.peek(database)) {
      setIsLoading(true);
    }
    try {
      const data = await monthlyDataCache.get(database, () => loadMonthlyData(database));
      setExpenses(data.expenses);
      setSalesPlan(data.salesPlan);
      const loadedDaysOpen = String(data.settings.daysOpenPerMonth);
      const loadedTargetProfit = formatTargetProfitInput(data.settings);
      setDaysOpen(loadedDaysOpen);
      setTargetProfit(loadedTargetProfit);
      setSavedDaysOpen(loadedDaysOpen);
      setSavedTargetProfit(loadedTargetProfit);
      setIsSettingsSaved(false);
      const preferredChannel = workspace.channels.find((item) => item.id === 'dine-in') ??
        workspace.channels.find((item) => item.isDefault) ??
        workspace.channels[0];
      setActiveChannel((current) =>
        workspace.channels.some((item) => item.id === current)
          ? current
          : (preferredChannel?.id ?? ''),
      );
      setError('');
      setHasLoaded(true);
    } catch (loadError) {
      console.error('Unable to load monthly expense report.', loadError);
      setError(t('breakeven.loadError'));
    } finally {
      setIsLoading(false);
    }
  }, [database, t, workspace.channels]);

  useFocusEffect(useCallback(() => {
    void loadData();
  }, [loadData]));

  const fractionDigits = currencyFractionDigits(workspace.settings.currencyCode, workspace.settings.locale);
  const currency = workspace.settings.currencyCode;
  const locale = workspace.settings.locale;
  const hasUnsavedSettings =
    daysOpen !== savedDaysOpen || targetProfit !== savedTargetProfit;
  const daysOpenValue = Number(daysOpen);
  const targetValue = useMemo(
    () => parseFormattedDecimalInput(targetProfit, locale) ?? new Decimal(0),
    [locale, targetProfit],
  );
  const expenseCost = useMemo(() => {
    try {
      return monthlyFixedCosts(expenses.map((expense) => ({
        id: expense.id,
        name: expense.name,
        amount: minorToAmount(expense.amountMinor, fractionDigits),
        frequency: expense.frequency,
        lifeMonths: expense.lifeMonths,
      })), Number.isInteger(daysOpenValue) && daysOpenValue >= 1 && daysOpenValue <= 31 ? daysOpenValue : 26);
    } catch (calculationError) {
      console.error('Unable to calculate monthly expenses.', calculationError);
      return new Decimal(0);
    }
  }, [daysOpenValue, expenses, fractionDigits]);

  const channelReports = useMemo(() => workspace.channels.map((channel): ChannelReport => {
    const planned = salesPlan.filter((row) => row.channelId === channel.id);
    const planByRecipe = new Map(planned.map((row) => [row.recipeId, row]));
    const dishContributions: ContributionInput[] = [];
    const allDishContributions: ContributionInput[] = [];
    const invalidUnitDishes: { recipeId: string; name: string }[] = [];
    const excludedDishes: string[] = [];
    let missingPrices = 0;
    let expectedPlates = 0;
    let hasExpectedSales = false;

    for (const recipe of workspace.recipes.filter((row) => !row.isSubRecipe)) {
      const recipeInput = workspace.recipeCostInputs.find((row) => row.id === recipe.id);
      if (!recipeInput) {
        continue;
      }
      const priceMinor = workspace.channelPrices.find(
        (price) => price.recipeId === recipe.id && price.channelId === channel.id,
      )?.priceMinor;
      if (priceMinor === undefined) {
        missingPrices += 1;
        continue;
      }
      const calculation = calculateBreakEvenDishContribution({
        recipe: recipeInput,
        channelId: channel.id,
        channel,
        priceMinor,
        fractionDigits,
        wastePct: workspace.wastePct,
        unitSizes: workspace.unitSizes,
        settings: workspace.settings,
      });
      if (calculation.kind === 'invalidUnits') {
        invalidUnitDishes.push({ recipeId: recipe.id, name: recipe.name });
        continue;
      }
      const contribution = calculation.contribution;
      const plan = planByRecipe.get(recipe.id);
      if (plan?.expectedPlatesPerMonth !== null && plan?.expectedPlatesPerMonth !== undefined) {
        expectedPlates += plan.expectedPlatesPerMonth;
        hasExpectedSales = true;
      }
      if (contribution.lte(0)) {
        excludedDishes.push(recipe.name);
        continue;
      }
      const dishContribution = {
        id: recipe.id,
        name: recipe.name,
        contribution,
        sharePct: plan?.sharePct,
      };
      dishContributions.push(dishContribution);
      allDishContributions.push(dishContribution);
    }

    const report = breakEven(expenseCost, dishContributions, daysOpenValue || 26, targetValue);
    const expectedProfit = hasExpectedSales
      ? allDishContributions.reduce((total, dish) => {
          const plannedPlates = planByRecipe.get(dish.id)?.expectedPlatesPerMonth;
          return total.plus(dish.contribution.mul(plannedPlates ?? 0));
        }, new Decimal(0)).minus(expenseCost)
      : null;
    return {
      channelId: channel.id,
      channelName: channel.name,
      totalPlates: report.plates,
      averageContribution: report.contributionPerPlate,
      expensePlates: expenses.map((expense) => ({
        expenseId: expense.id,
        plates: platesPerExpense(expenseMonthlyAmount(expense, fractionDigits, daysOpenValue || 26), report.contributionPerPlate),
      })),
      dishContributions,
      allDishContributions,
      missingPrices,
      invalidUnitDishes,
      excludedDishes,
      expectedPlates,
      expectedProfit,
      assumesEqualSales: report.assumesEqualSales,
    };
  }), [daysOpenValue, expenseCost, expenses, fractionDigits, salesPlan, targetValue, workspace]);

  const activeReport = channelReports.find((report) => report.channelId === activeChannel);
  const scenarioPlates = useMemo(() => {
    if (!activeReport) return null;
    const channel = workspace.channels.find((item) => item.id === activeChannel);
    if (!channel) return null;
    const utilityCosts = expenses
      .filter((expense) => ['electricity', 'water', 'gas'].includes(expense.category))
      .reduce(
        (total, expense) =>
          total.plus(expenseMonthlyAmount(expense, fractionDigits, daysOpenValue || 26)),
        new Decimal(0),
      );
    const feePct = new Decimal(channel.commissionPct).plus(channel.paymentFeePct).div(100);
    const grossIncrease = new Decimal(priceIncrease);
    const netIncrease = workspace.settings.pricesIncludeTax
      ? grossIncrease.div(new Decimal(1).plus(new Decimal(workspace.settings.taxPct).div(100)))
      : grossIncrease;
    const feeBaseIncrease = workspace.settings.feesOnTaxIncludedPrice
      ? grossIncrease
      : netIncrease;
    const contributionIncrease = netIncrease.minus(feeBaseIncrease.mul(feePct));
    const dishes = activeReport.allDishContributions.map((dish) => ({
      ...dish,
      contribution: dish.contribution.plus(contributionIncrease),
    }));
    return breakEven(
      expenseCost.plus(utilityCosts.mul(utilityIncreasePct).div(100)),
      dishes,
      daysOpenValue || 26,
      targetValue,
    ).plates;
  }, [
    activeChannel,
    activeReport,
    daysOpenValue,
    expenseCost,
    expenses,
    fractionDigits,
    priceIncrease,
    targetValue,
    utilityIncreasePct,
    workspace.channels,
    workspace.settings.feesOnTaxIncludedPrice,
    workspace.settings.pricesIncludeTax,
    workspace.settings.taxPct,
  ]);
  const formatMoney = (value: Decimal) => formatCurrency(value, currency, locale);
  const templates = expenseTemplates(t);
  const hasMonthlyWages = expenses.some((expense) => ['staffWages', 'ownersPay'].includes(expense.category));
  const hasRecipeLabor = workspace.recipeCostInputs.some(
    (recipe) => Number(recipe.laborMinutes) > 0,
  );

  const openNewExpense = (category?: string) => {
    const template = category ? templates.find((item) => item.category === category) : undefined;
    setEditingExpense({
      name: template?.name ?? '',
      category: template?.category ?? 'other',
      amountMinor: 0,
      frequency: category === 'equipment' ? 'equipment' : 'monthly',
      lifeMonths: category === 'equipment' ? 24 : null,
    });
    setExpenseAmount('');
    setExpenseSheetOpen(true);
  };

  const saveDraft = async () => {
    if (!editingExpense) return;
    setIsSaving(true);
    setError('');
    try {
      const parsedAmount = parseFormattedDecimalInput(expenseAmount, locale);
      const amountMinor = parsedAmount?.gte(0) ? toMinorUnits(parsedAmount, fractionDigits) : null;
      if (amountMinor === null) {
        setError(t('breakeven.amountError', { digits: fractionDigits, currency }));
        return;
      }
      await saveExpense(database, { ...editingExpense, amountMinor });
      setExpenseSheetOpen(false);
      await loadData();
    } catch (saveError) {
      console.error('Unable to save monthly expense.', saveError);
      setError(t('breakeven.saveError'));
    } finally {
      setIsSaving(false);
    }
  };

  const saveMonthlyPlanSettings = async (nextDays: string, nextTarget: string) => {
    const days = Number(nextDays);
    const target = parseFormattedDecimalInput(nextTarget, locale);
    const targetMinor = target?.gte(0) ? toMinorUnits(target, fractionDigits) : null;
    if (
      !Number.isInteger(days) ||
      days < 1 ||
      days > 31 ||
      target === null ||
      targetMinor === null
    ) {
      setError(t('breakeven.settingsError'));
      return;
    }
    setIsSavingSettings(true);
    setIsSettingsSaved(false);
    setError('');
    try {
      await saveMonthlySettings(database, days, targetMinor);
      const savedDays = String(days);
      const savedProfit = formatDecimalInput(target.toString(), locale);
      setDaysOpen(savedDays);
      setTargetProfit(savedProfit);
      setSavedDaysOpen(savedDays);
      setSavedTargetProfit(savedProfit);
      setError('');
      setIsSettingsSaved(true);
    } catch (saveError) {
      console.error('Unable to save monthly report settings.', saveError);
      setError(t('breakeven.saveError'));
    } finally {
      setIsSavingSettings(false);
    }
  };

  const saveMix = async (recipeId: string, shareValue: string, expectedValue: string) => {
    const parsedShare = shareValue.trim()
      ? parseFormattedDecimalInput(shareValue, locale)
      : null;
    const parsedExpected = expectedValue.trim() ? parseDecimal(expectedValue, locale) : null;
    if (shareValue.trim() && (!parsedShare || parsedShare.lt(0) || parsedShare.gt(100))) {
      setError(t('breakeven.shareMixError'));
      return;
    }
    if (
      expectedValue.trim() &&
      (!parsedExpected || !parsedExpected.isInteger() || parsedExpected.lt(0) ||
        !Number.isSafeInteger(parsedExpected.toNumber()))
    ) {
      setError(t('breakeven.expectedSalesError'));
      return;
    }
    const assignedShares = activeReport?.dishContributions.reduce((total, dish) => {
      if (dish.id === recipeId) return total;
      const currentShare = shareDraft[dish.id] ?? salesPlan.find(
        (row) => row.recipeId === dish.id && row.channelId === activeChannel,
      )?.sharePct;
      return total.plus(currentShare ? new Decimal(currentShare) : 0);
    }, new Decimal(0)) ?? new Decimal(0);
    if (parsedShare && assignedShares.plus(parsedShare).gt(100)) {
      setError(t('breakeven.shareTotalError'));
      return;
    }
    try {
      await saveDishSalesPlan(
        database,
        recipeId,
        activeChannel,
        parsedShare?.toString() ?? null,
        parsedExpected?.toNumber() ?? null,
      );
      setSalesPlan(await listAllSalesPlan(database));
      setError('');
    } catch (saveError) {
      console.error('Unable to save dish sales mix.', saveError);
      setError(t('breakeven.saveError'));
    }
  };

  const shareReport = async () => {
    if (!activeReport) return;
    setPdfError('');
    const rows = activeReport.expensePlates.map((item) => {
      const expense = expenses.find((entry) => entry.id === item.expenseId);
      const amount = expense ? expenseMonthlyAmount(expense, fractionDigits, daysOpenValue || 26) : new Decimal(0);
      return `<tr><td>${escapeHtml(expense?.name ?? '')}</td><td>${escapeHtml(formatMoney(amount))}</td><td>${item.plates ?? '-'}</td></tr>`;
    }).join('');
    const html = `<html><body><h1>${escapeHtml(t('breakeven.reportTitle'))}</h1><p>${escapeHtml(activeReport.channelName)}</p><h2>${activeReport.totalPlates ?? escapeHtml(t('breakeven.impossible'))} ${escapeHtml(t('breakeven.plates'))}</h2><p>${escapeHtml(t('breakeven.fixedCosts'))}: ${escapeHtml(formatMoney(expenseCost))}</p><table><thead><tr><th>${escapeHtml(t('breakeven.expense'))}</th><th>${escapeHtml(t('breakeven.monthlyAmount'))}</th><th>${escapeHtml(t('breakeven.platesRequired'))}</th></tr></thead><tbody>${rows}</tbody></table><p>${escapeHtml(t('breakeven.disclaimer'))}</p></body></html>`;
    try {
      await sharePdfFile(html, t('breakeven.shareTitle'));
    } catch (shareError) {
      console.error('Unable to share monthly break-even report.', shareError);
      setPdfError(shareError instanceof SharingUnavailableError ? t('breakeven.sharingUnavailable') : t('breakeven.reportShareError'));
    }
  };

  if (isLoading && !hasLoaded) {
    return <MonthlyBreakEvenSkeleton label={t('breakeven.loading')} />;
  }

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerStyle={{ gap: 14, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 28 }}
      keyboardShouldPersistTaps="handled">
      <View style={{ position: 'relative', gap: 14 }}>
        <LinearGradient
          pointerEvents="none"
          colors={[HERO_BOTTOM, Colors.light.background]}
          locations={[0.25, 1]}
          style={{
            position: 'absolute',
            top: -16,
            left: -16,
            right: -16,
            height: 140,
          }}
        />
        {error ? <Text accessibilityRole="alert" className="rounded-2xl bg-badSoft p-3 font-inter text-sm text-bad">{error}</Text> : null}
        <View className="gap-3 rounded-3xl border border-line bg-surface p-4">
          <Text className="font-inter-bold text-base text-ink">{t('breakeven.settingsTitle')}</Text>
          <TextField
            label={t('breakeven.daysOpen')}
            value={daysOpen}
            keyboardType="decimal-pad"
            onChangeText={(value) => {
              setDaysOpen(value);
              setIsSettingsSaved(false);
            }}
          />
          <TextField
            label={t('breakeven.targetProfit')}
            value={targetProfit}
            keyboardType="decimal-pad"
            prefix={workspace.settings.currencyCode}
            onChangeText={(value) => {
              setTargetProfit(formatDecimalInput(value, locale));
              setIsSettingsSaved(false);
            }}
          />
          <Button
            label={isSavingSettings ? t('breakeven.saving') : t('settings.save')}
            onPress={() => void saveMonthlyPlanSettings(daysOpen, targetProfit)}
            disabled={isSavingSettings || !hasUnsavedSettings}
          />
          {isSettingsSaved ? (
            <Text accessibilityRole="summary" className="font-inter text-sm text-good">
              {t('settings.saved')}
            </Text>
          ) : null}
        </View>
      </View>

      <View className="gap-3 rounded-3xl border border-line bg-surface p-4">
        <View className="flex-row items-center justify-between gap-2">
          <View className="min-w-0 flex-1">
            <Text className="font-inter-bold text-base text-ink">{t('breakeven.expenses')}</Text>
            <Text className="mt-1 font-inter text-xs leading-5 text-muted">{t('breakeven.expenseHint')}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => openNewExpense()}
            className="min-h-11 flex-row items-center gap-1 rounded-xl bg-brand px-3">
            <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} tintColor="#FFFFFF" size={16} />
            <Text className="font-inter-semibold text-sm text-white">{t('breakeven.addExpense')}</Text>
          </Pressable>
        </View>
        {expenses.length ? expenses.map((expense) => (
          <View key={expense.id} className="min-h-14 flex-row items-center gap-2 border-t border-line pt-2">
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setEditingExpense({
                  id: expense.id,
                  name: expense.name,
                  category: expense.category,
                  amountMinor: expense.amountMinor,
                  frequency: expense.frequency,
                  lifeMonths: expense.lifeMonths,
                });
                setExpenseAmount(minorToAmount(expense.amountMinor, fractionDigits));
                setExpenseSheetOpen(true);
              }}
              className="min-w-0 flex-1 flex-row items-center justify-between gap-2">
              <View className="min-w-0 flex-1">
              <Text className="font-inter-semibold text-sm text-ink">{expense.name}</Text>
              <Text className="font-inter text-xs text-muted">{t(`breakeven.frequency.${expense.frequency}`)}</Text>
              </View>
              <Text className="font-inter-semibold text-sm text-ink">{formatMoney(new Decimal(minorToAmount(expense.amountMinor, fractionDigits)))}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={t('breakeven.deleteExpense', { name: expense.name })} hitSlop={8} onPress={() => void deleteExpense(database, expense.id).then(loadData).catch((deleteError: unknown) => {
              console.error('Unable to delete monthly expense.', deleteError);
              setError(t('breakeven.saveError'));
            })}>
              <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={Colors.light.bad} size={17} />
            </Pressable>
          </View>
        )) : (
          <View className="gap-2 border-t border-line pt-3">
            <Text className="font-inter text-sm leading-5 text-muted">{t('breakeven.noExpenses')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
              {templates.map((template) => (
                <Pressable key={template.category} onPress={() => openNewExpense(template.category)} className="min-h-10 items-center justify-center rounded-full border border-line bg-bg px-3">
                  <Text className="font-inter-semibold text-xs text-brand">{template.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
      </View>

      {workspace.channels.length ? (
        <View className="gap-3 rounded-3xl border border-line bg-surface p-4">
          <Text className="font-inter-bold text-base text-ink">{t('breakeven.channels')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
            {workspace.channels.map((channel) => (
              <Pressable key={channel.id} accessibilityRole="button" accessibilityState={{ selected: activeChannel === channel.id }} onPress={() => setActiveChannel(channel.id)} className={`min-h-10 items-center justify-center rounded-full border px-4 ${activeChannel === channel.id ? 'border-brand bg-brand' : 'border-line bg-bg'}`}>
                <Text className={`font-inter-semibold text-sm ${activeChannel === channel.id ? 'text-white' : 'text-ink'}`}>{channel.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {activeReport?.invalidUnitDishes.length ? (
            <View className="gap-1 rounded-2xl border border-line bg-warnSoft p-3.5">
              <Text className="font-inter-semibold text-sm leading-5 text-ink">
                {t('breakeven.invalidUnitDishes')}
              </Text>
              {activeReport.invalidUnitDishes.map((dish) => (
                <Pressable
                  accessibilityRole="button"
                  key={dish.recipeId}
                  onPress={() => router.push(`/recipe/${dish.recipeId}`)}
                  className="min-h-11 justify-center">
                  <Text className="font-inter-semibold text-sm text-brand">
                    {t('breakeven.fixDishUnits', { name: dish.name })}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {expenses.length === 0 || (
            !activeReport?.dishContributions.length && !activeReport?.excludedDishes.length
          ) ? (
            <View className="items-center gap-2 rounded-2xl bg-bg p-4">
              <Text className="font-inter-bold text-base text-ink">{t('breakeven.reportEmptyTitle')}</Text>
              <Text className="text-center font-inter text-sm leading-5 text-muted">{expenses.length === 0
                ? t('breakeven.reportAddExpense')
                : activeReport?.invalidUnitDishes.length
                  ? t('breakeven.reportFixUnits')
                  : t('breakeven.reportAddPrice')}</Text>
              {activeReport?.missingPrices ? <Text className="text-center font-inter text-xs text-muted">{t('breakeven.missingPrices', { count: activeReport.missingPrices })}</Text> : null}
            </View>
          ) : activeReport ? (
            <>
              {channelReports.length > 1 ? (
                <View className="gap-2">
                  <Text className="font-inter-semibold text-sm text-ink">{t('breakeven.channelComparison')}</Text>
                  {channelReports.map((report) => (
                    <View key={report.channelId} className="flex-row items-center justify-between gap-2 rounded-xl bg-bg px-3 py-2">
                      <Text className="flex-1 font-inter text-sm text-ink">{report.channelName}</Text>
                      <Text className="font-inter-bold text-sm text-brand">{report.totalPlates === null ? t('breakeven.impossible') : t('breakeven.plateCount', { count: report.totalPlates })}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
              {activeReport.totalPlates === null ? (
                <View className="gap-2 rounded-2xl bg-badSoft p-4">
                  <Text className="font-inter-bold text-base text-bad">{t('breakeven.impossible')}</Text>
                  <Text className="font-inter text-sm leading-5 text-ink">{t('breakeven.nonPositiveContribution')}</Text>
                </View>
              ) : (
                <View className="gap-2 rounded-2xl bg-brandSoft p-4">
                  <Text className="font-inter-bold text-[22px] leading-7 text-brand">{t('breakeven.headline', { count: activeReport.totalPlates })}</Text>
                  <Text className="font-inter text-sm leading-5 text-ink">{t('breakeven.fixedCostsSummary', { amount: formatMoney(expenseCost) })}</Text>
                  <Text className="font-inter text-sm leading-5 text-ink">{t('breakeven.dailyPlates', { count: Math.ceil(activeReport.totalPlates / Math.max(1, daysOpenValue || 26)), days: daysOpenValue || 26 })}</Text>
                  <Text className="font-inter text-xs leading-5 text-muted">{t('breakeven.contribution', { amount: formatMoney(activeReport.averageContribution) })}</Text>
                </View>
              )}
              {activeReport.assumesEqualSales ? <Text className="font-inter text-xs leading-5 text-muted">{t('breakeven.equalMixHint')}</Text> : null}
              <View className="gap-2 rounded-2xl border border-line bg-surface p-3">
                <Text className="font-inter-bold text-sm text-ink">{t('breakeven.whatIf')}</Text>
                <Text className="font-inter text-xs text-muted">{t('breakeven.utilityIncrease', { percent: utilityIncreasePct })}</Text>
                <Slider
                  accessibilityLabel={t('breakeven.utilityIncreaseLabel')}
                  minimumValue={0}
                  maximumValue={50}
                  step={1}
                  value={utilityIncreasePct}
                  onValueChange={setUtilityIncreasePct}
                  minimumTrackTintColor={Colors.light.tint}
                  maximumTrackTintColor={Colors.light.line}
                  thumbTintColor={Colors.light.tint}
                  thumbSize={26}
                  style={{ height: 44, width: '100%' }}
                />
                <Text className="font-inter text-xs text-muted">{t('breakeven.priceIncrease', { amount: formatMoney(new Decimal(priceIncrease)) })}</Text>
                <Slider
                  accessibilityLabel={t('breakeven.priceIncreaseLabel')}
                  minimumValue={0}
                  maximumValue={20}
                  step={fractionDigits === 0 ? 1 : 0.1}
                  value={priceIncrease}
                  onValueChange={setPriceIncrease}
                  minimumTrackTintColor={Colors.light.tint}
                  maximumTrackTintColor={Colors.light.line}
                  thumbTintColor={Colors.light.tint}
                  thumbSize={26}
                  style={{ height: 44, width: '100%' }}
                />
                <Text className="font-inter-semibold text-sm text-brand">
                  {scenarioPlates === null
                    ? t('breakeven.impossible')
                    : t('breakeven.whatIfPlates', { count: scenarioPlates })}
                </Text>
              </View>
              {activeReport.excludedDishes.length ? <Text className="font-inter text-xs leading-5 text-warn">{t('breakeven.excludedDishes', { dishes: activeReport.excludedDishes.join(', ') })}</Text> : null}
              {activeReport.missingPrices ? <Text className="font-inter text-xs leading-5 text-muted">{t('breakeven.missingPrices', { count: activeReport.missingPrices })}</Text> : null}
              <View className="gap-2">
                <Text className="font-inter-bold text-base text-ink">{t('breakeven.perExpense')}</Text>
                {activeReport.expensePlates.map((item) => {
                  const expense = expenses.find((entry) => entry.id === item.expenseId);
                  if (!expense) return null;
                  return (
                    <View key={expense.id} className="flex-row items-center justify-between gap-2 border-b border-line py-2">
                      <View className="min-w-0 flex-1">
                        <Text className="font-inter text-sm text-ink">{expense.name}</Text>
                        <Text className="font-inter text-xs text-muted">{formatMoney(expenseMonthlyAmount(expense, fractionDigits, daysOpenValue || 26))}</Text>
                      </View>
                      <Text className="font-inter-semibold text-sm text-brand">{item.plates === null ? '—' : t('breakeven.plateCount', { count: item.plates })}</Text>
                    </View>
                  );
                })}
              </View>
              <View className="gap-3">
                <Text className="font-inter-bold text-base text-ink">{t('breakeven.menuMix')}</Text>
                {activeReport.dishContributions.map((dish) => {
                  const plan = salesPlan.find((row) => row.recipeId === dish.id && row.channelId === activeChannel);
                  const draftKey = `${activeChannel}:${dish.id}`;
                  return (
                    <View key={dish.id} className="gap-2 border-b border-line py-2">
                      <Pressable accessibilityRole="button" onPress={() => router.push(`/recipe/${dish.id}`)} className="min-h-11 justify-center">
                        <Text numberOfLines={1} className="font-inter-semibold text-sm text-ink">{dish.name}</Text>
                        <Text className="font-inter text-xs text-muted">{formatMoney(dish.contribution)} {t('breakeven.contributionUnit')}</Text>
                      </Pressable>
                      <View className="flex-row gap-2">
                        <View className="min-w-0 flex-1">
                          <TextField label={t('breakeven.shareLabel', { name: dish.name })} value={shareDraft[draftKey] ?? plan?.sharePct ?? ''} placeholder={t('breakeven.sharePlaceholder')} suffix="%" keyboardType="decimal-pad" onChangeText={(value) => {
                            const nextValue = formatDecimalInput(value, locale);
                            setShareDraft((current) => ({ ...current, [draftKey]: nextValue }));
                          }} onBlur={() => void saveMix(
                            dish.id,
                            shareDraft[draftKey] ?? plan?.sharePct ?? '',
                            expectedSalesDraft[draftKey] ?? '',
                          )} />
                        </View>
                        <View className="min-w-0 flex-1">
                          <TextField
                            label={t('breakeven.expectedSalesLabel', { name: dish.name })}
                            value={expectedSalesDraft[draftKey] ?? ''}
                            placeholder="—"
                            keyboardType="decimal-pad"
                            onChangeText={(value) => setExpectedSalesDraft((current) => ({ ...current, [draftKey]: value }))}
                            onBlur={() => void saveMix(
                              dish.id,
                              shareDraft[draftKey] ?? plan?.sharePct ?? '',
                              expectedSalesDraft[draftKey] ?? '',
                            )}
                          />
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
              {hasMonthlyWages && hasRecipeLabor ? (
                <Text className="rounded-xl bg-warnSoft p-3 font-inter text-xs leading-5 text-ink">
                  {t('breakeven.wagesWarning')}
                </Text>
              ) : null}
              {activeReport.expectedProfit !== null ? (
                <View className={`rounded-2xl p-3 ${activeReport.expectedProfit.gte(0) ? 'bg-goodSoft' : 'bg-warnSoft'}`}>
                  <Text className="font-inter-semibold text-sm leading-5 text-ink">{t(activeReport.expectedProfit.gte(0) ? 'breakeven.expectedProfit' : 'breakeven.expectedGap', {
                    plates: activeReport.expectedPlates,
                    amount: formatMoney(activeReport.expectedProfit.abs()),
                  })}</Text>
                </View>
              ) : null}
              <Text className="font-inter text-xs leading-5 text-muted">{t('breakeven.disclaimer')}</Text>
              {pdfError ? <Text accessibilityRole="alert" className="font-inter text-sm text-bad">{pdfError}</Text> : null}
              <Button label={t('breakeven.shareReport')} variant="secondary" onPress={() => void shareReport()} />
            </>
          ) : null}
        </View>
      ) : null}

      <BottomSheet
        visible={isExpenseSheetOpen}
        title={editingExpense?.id ? t('breakeven.editExpense') : t('breakeven.addExpense')}
        closeLabel={t('breakeven.close')}
        onClose={() => setExpenseSheetOpen(false)}>
        {editingExpense ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14, padding: 16, paddingBottom: 28 }}>
            <TextField label={t('breakeven.expenseName')} value={editingExpense.name} onChangeText={(name) => setEditingExpense({ ...editingExpense, name })} />
            <Text className="font-inter-semibold text-sm text-ink">{t('breakeven.categoryLabel')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
              {templates.map((template) => (
                <Pressable
                  key={template.category}
                  accessibilityRole="button"
                  accessibilityState={{ selected: editingExpense.category === template.category }}
                  onPress={() => setEditingExpense({
                    ...editingExpense,
                    category: template.category,
                    name: template.name,
                    ...(template.category === 'equipment'
                      ? { frequency: 'equipment' as const, lifeMonths: editingExpense.lifeMonths ?? 24 }
                      : editingExpense.frequency === 'equipment'
                        ? { frequency: 'monthly' as const, lifeMonths: null }
                      : {}),
                  })}
                  className={`min-h-10 items-center justify-center rounded-full border px-3 ${
                    editingExpense.category === template.category ? 'border-brand bg-brand' : 'border-line bg-bg'
                  }`}>
                  <Text className={`font-inter-semibold text-xs ${
                    editingExpense.category === template.category ? 'text-white' : 'text-ink'
                  }`}>{template.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <TextField
              label={t('breakeven.expenseAmount')}
              value={expenseAmount}
              keyboardType="decimal-pad"
              prefix={currency}
              onChangeText={setExpenseAmount}
              onBlur={() => setExpenseAmount((value) => formatDecimalInput(value, locale))}
            />
            <Text className="font-inter-semibold text-sm text-ink">{t('breakeven.frequencyLabel')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {FREQUENCIES.map((frequency) => (
                <Pressable key={frequency} accessibilityRole="button" accessibilityState={{ selected: editingExpense.frequency === frequency }} onPress={() => setEditingExpense({ ...editingExpense, frequency, lifeMonths: frequency === 'equipment' ? editingExpense.lifeMonths ?? 24 : null })} className={`min-h-10 items-center justify-center rounded-full border px-3 ${editingExpense.frequency === frequency ? 'border-brand bg-brand' : 'border-line bg-bg'}`}>
                  <Text className={`font-inter-semibold text-xs ${editingExpense.frequency === frequency ? 'text-white' : 'text-ink'}`}>{t(`breakeven.frequency.${frequency}`)}</Text>
                </Pressable>
              ))}
            </View>
            {editingExpense.frequency === 'equipment' ? <TextField label={t('breakeven.lifeMonths')} value={String(editingExpense.lifeMonths ?? '')} keyboardType="decimal-pad" onChangeText={(value) => setEditingExpense({ ...editingExpense, lifeMonths: Number(value) || null })} /> : null}
            {error ? <Text accessibilityRole="alert" className="font-inter text-sm text-bad">{error}</Text> : null}
            <Button label={isSaving ? t('breakeven.saving') : t('breakeven.saveExpense')} disabled={isSaving} onPress={() => void saveDraft()} />
          </ScrollView>
        ) : null}
      </BottomSheet>
    </ScrollView>
  );
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}
