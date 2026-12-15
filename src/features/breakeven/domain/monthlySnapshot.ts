import { Decimal } from 'decimal.js';

import {
  breakEven,
  monthlyFixedCosts,
  type ContributionInput,
  type ExpenseFrequency,
} from '@core/costing/monthlyBreakEven';
import type { RecipeCostInput } from '@core/costing/costEngine';
import type { RecipeUnitSizes } from '@core/costing/units';

import { calculateBreakEvenDishContribution } from './calculateBreakEvenDishContribution';

export interface MonthlySnapshotExpenseInput {
  id: string;
  name: string;
  amountMinor: number;
  frequency: ExpenseFrequency;
  lifeMonths: number | null;
  isActive?: boolean;
}

export interface MonthlySalesPlanInput {
  recipeId: string;
  channelId: string;
  sharePct: string | null;
}

export interface MonthlySnapshotResult {
  /** Sum of monthly-converted expenses, excluding the profit target. */
  monthlyExpenses: Decimal;
  targetProfit: Decimal;
  /** Expenses + target profit: what sales must cover each month. */
  monthlyNeeded: Decimal;
  contributionPerPlate: Decimal;
  platesNeeded: number | null;
  platesPerDay: Decimal | null;
  daysOpen: number;
  expenseCount: number;
  pricedDishCount: number;
}

/**
 * Core break-even math for the dashboard snapshot. Mirrors the monthly tab:
 * share-weighted average contribution (equal sales when no plan shares),
 * plates = ceil((expenses + target profit) / contribution per plate).
 */
export function calculateMonthlyNeeded(input: {
  monthlyExpenses: Decimal;
  targetProfit: Decimal;
  contributions: ContributionInput[];
  daysOpen: number;
}): Pick<
  MonthlySnapshotResult,
  'monthlyNeeded' | 'contributionPerPlate' | 'platesNeeded' | 'platesPerDay'
> {
  const report = breakEven(
    input.monthlyExpenses,
    input.contributions,
    input.daysOpen,
    input.targetProfit,
  );
  return {
    monthlyNeeded: report.monthlyCost,
    contributionPerPlate: report.contributionPerPlate,
    platesNeeded: report.plates,
    platesPerDay: report.platesPerDay,
  };
}

function minorToAmount(amountMinor: number, fractionDigits: number) {
  return new Decimal(amountMinor).div(new Decimal(10).pow(fractionDigits)).toString();
}

export function buildMonthlySnapshot(input: {
  workspace: {
    recipes: { id: string; isSubRecipe: boolean }[];
    recipeCostInputs: RecipeCostInput[];
    channelPrices: { recipeId: string; channelId: string; priceMinor: number }[];
    channels: {
      id: string;
      commissionPct: string;
      paymentFeePct: string;
    }[];
    wastePct: string;
    unitSizes: RecipeUnitSizes;
    settings: {
      pricesIncludeTax: boolean;
      taxPct: string;
      feesOnTaxIncludedPrice: boolean;
    };
  };
  expenses: MonthlySnapshotExpenseInput[];
  salesPlan: MonthlySalesPlanInput[];
  channelId: string;
  daysOpen: number;
  targetMonthlyProfitMinor: number;
  fractionDigits: number;
}): MonthlySnapshotResult {
  const { workspace, channelId, fractionDigits } = input;
  const daysOpen =
    Number.isInteger(input.daysOpen) && input.daysOpen >= 1 && input.daysOpen <= 31
      ? input.daysOpen
      : 26;
  const activeExpenses = input.expenses.filter((expense) => expense.isActive !== false);
  const monthlyExpenses = monthlyFixedCosts(
    activeExpenses.map((expense) => ({
      id: expense.id,
      name: expense.name,
      amount: minorToAmount(expense.amountMinor, fractionDigits),
      frequency: expense.frequency,
      lifeMonths: expense.lifeMonths,
    })),
    daysOpen,
  );
  const targetProfit = new Decimal(
    minorToAmount(input.targetMonthlyProfitMinor, fractionDigits),
  );

  const channel = workspace.channels.find((entry) => entry.id === channelId);
  const contributions: ContributionInput[] = [];
  if (channel) {
    const planByRecipe = new Map(
      input.salesPlan
        .filter((row) => row.channelId === channelId)
        .map((row) => [row.recipeId, row]),
    );
    for (const recipe of workspace.recipes.filter((row) => !row.isSubRecipe)) {
      const recipeInput = workspace.recipeCostInputs.find((row) => row.id === recipe.id);
      const priceMinor = workspace.channelPrices.find(
        (price) => price.recipeId === recipe.id && price.channelId === channelId,
      )?.priceMinor;
      if (!recipeInput || priceMinor === undefined) {
        continue;
      }
      const calculation = calculateBreakEvenDishContribution({
        recipe: recipeInput,
        channelId,
        channel,
        priceMinor,
        fractionDigits,
        wastePct: workspace.wastePct,
        unitSizes: workspace.unitSizes,
        settings: workspace.settings,
      });
      if (calculation.kind === 'invalidUnits' || calculation.contribution.lte(0)) {
        continue;
      }
      contributions.push({
        id: recipe.id,
        name: recipe.id,
        contribution: calculation.contribution,
        sharePct: planByRecipe.get(recipe.id)?.sharePct,
      });
    }
  }

  return {
    monthlyExpenses,
    targetProfit,
    ...calculateMonthlyNeeded({
      monthlyExpenses,
      targetProfit,
      contributions,
      daysOpen,
    }),
    daysOpen,
    expenseCount: activeExpenses.length,
    pricedDishCount: contributions.length,
  };
}
