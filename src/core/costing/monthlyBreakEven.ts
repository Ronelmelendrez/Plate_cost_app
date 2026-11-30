import { Decimal } from 'decimal.js';

export type ExpenseFrequency =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'yearly'
  | 'equipment';

export interface MonthlyExpenseInput {
  id: string;
  name: string;
  amount: string;
  frequency: ExpenseFrequency;
  lifeMonths?: number | null;
}

export interface ContributionInput {
  id: string;
  name: string;
  contribution: Decimal;
  sharePct?: string | null;
}

export interface BreakEvenResult {
  monthlyCost: Decimal;
  contributionPerPlate: Decimal;
  plates: number | null;
  platesPerDay: Decimal | null;
  mixShares: Map<string, Decimal>;
  assumesEqualSales: boolean;
}

export function monthlyFixedCosts(expenses: MonthlyExpenseInput[], daysOpenPerMonth: number) {
  if (!Number.isInteger(daysOpenPerMonth) || daysOpenPerMonth < 1 || daysOpenPerMonth > 31) {
    throw new Error('Days open per month must be a whole number from 1 to 31.');
  }

  return expenses.reduce((total, expense) => {
    const amount = new Decimal(expense.amount);
    if (!amount.isFinite() || amount.lt(0)) {
      throw new Error('Expense amounts must be finite and non-negative.');
    }

    let monthlyAmount: Decimal;
    switch (expense.frequency) {
      case 'daily':
        monthlyAmount = amount.mul(daysOpenPerMonth);
        break;
      case 'weekly':
        monthlyAmount = amount.mul(52).div(12);
        break;
      case 'monthly':
        monthlyAmount = amount;
        break;
      case 'quarterly':
        monthlyAmount = amount.div(3);
        break;
      case 'yearly':
        monthlyAmount = amount.div(12);
        break;
      case 'equipment':
        if (!Number.isInteger(expense.lifeMonths) || (expense.lifeMonths ?? 0) < 1) {
          throw new Error('Equipment lifespan must be a whole number of months.');
        }
        monthlyAmount = amount.div(expense.lifeMonths as number);
        break;
      default: {
        const exhaustiveFrequency: never = expense.frequency;
        throw new Error(`Unsupported expense frequency: ${exhaustiveFrequency}.`);
      }
    }

    return total.plus(monthlyAmount);
  }, new Decimal(0));
}

function resolveMixShares(dishes: ContributionInput[]) {
  const active = dishes.filter((dish) => dish.contribution.gt(0));
  const explicit = active
    .map((dish) => ({
      dish,
      share: dish.sharePct ? new Decimal(dish.sharePct) : new Decimal(0),
    }))
    .filter((entry) => entry.share.gt(0));
  const missing = active.filter(
    (dish) => !explicit.some((entry) => entry.dish.id === dish.id),
  );
  const explicitTotal = explicit.reduce((total, entry) => total.plus(entry.share), new Decimal(0));
  if (explicitTotal.gt(100)) {
    throw new Error('Menu mix shares cannot add up to more than 100%.');
  }
  const remaining = new Decimal(100).minus(explicitTotal);
  const shares = new Map<string, Decimal>();

  if (explicit.length === 0) {
    active.forEach((dish) => shares.set(dish.id, new Decimal(1).div(active.length || 1)));
    return { shares, assumesEqualSales: true };
  }

  for (const entry of explicit) {
    shares.set(entry.dish.id, entry.share.div(100));
  }
  if (missing.length > 0) {
    const missingShare = remaining.div(missing.length);
    missing.forEach((dish) => shares.set(dish.id, missingShare.div(100)));
  } else if (explicitTotal.lt(100)) {
    for (const entry of explicit) {
      shares.set(entry.dish.id, entry.share.div(explicitTotal));
    }
  }
  return { shares, assumesEqualSales: false };
}

export function breakEven(
  fixedCosts: Decimal,
  dishes: ContributionInput[],
  daysOpenPerMonth: number,
  targetMonthlyProfit: Decimal = new Decimal(0),
): BreakEvenResult {
  if (fixedCosts.lt(0) || targetMonthlyProfit.lt(0)) {
    throw new Error('Fixed costs and target profit cannot be negative.');
  }
  if (!Number.isInteger(daysOpenPerMonth) || daysOpenPerMonth < 1 || daysOpenPerMonth > 31) {
    throw new Error('Days open per month must be a whole number from 1 to 31.');
  }

  const { shares, assumesEqualSales } = resolveMixShares(dishes);
  const contributionPerPlate = dishes.reduce((total, dish) => {
    const share = shares.get(dish.id);
    return share ? total.plus(dish.contribution.mul(share)) : total;
  }, new Decimal(0));
  const monthlyCost = fixedCosts.plus(targetMonthlyProfit);
  const plates =
    contributionPerPlate.gt(0) && monthlyCost.gt(0)
      ? monthlyCost.div(contributionPerPlate).ceil().toNumber()
      : contributionPerPlate.gt(0)
        ? 0
        : null;

  return {
    monthlyCost,
    contributionPerPlate,
    plates,
    platesPerDay: plates === null ? null : new Decimal(plates).div(daysOpenPerMonth),
    mixShares: shares,
    assumesEqualSales,
  };
}

export function platesPerExpense(expenseMonthlyAmount: Decimal, contributionPerPlate: Decimal) {
  if (expenseMonthlyAmount.lt(0)) {
    throw new Error('Expense amounts cannot be negative.');
  }
  return contributionPerPlate.gt(0)
    ? expenseMonthlyAmount.div(contributionPerPlate).ceil().toNumber()
    : null;
}
