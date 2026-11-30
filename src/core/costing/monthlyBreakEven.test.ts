import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';

import {
  breakEven,
  monthlyFixedCosts,
  platesPerExpense,
  type MonthlyExpenseInput,
} from './monthlyBreakEven';
import { currencyFractionDigits, formatCurrency } from './money';

describe('monthly break-even calculations', () => {
  it('converts recurring and equipment expenses to monthly costs', () => {
    const expenses: MonthlyExpenseInput[] = [
      { id: 'weekly', name: 'Weekly', amount: '700', frequency: 'weekly' },
      { id: 'daily', name: 'Daily', amount: '50', frequency: 'daily' },
      { id: 'oven', name: 'Oven', amount: '24000', frequency: 'equipment', lifeMonths: 24 },
    ];

    expect(monthlyFixedCosts(expenses, 26).toString()).toBe('5333.3333333333333333');
    expect(
      monthlyFixedCosts([{ id: 'weekly', name: 'Weekly', amount: '700', frequency: 'weekly' }], 26)
        .toDecimalPlaces(0)
        .toNumber(),
    ).toBe(3033);
  });

  it('rounds single-dish plates up and computes per-expense plate counts', () => {
    const contribution = new Decimal('24.04232');
    const report = breakEven(
      new Decimal(12600),
      [{ id: 'chicken', name: 'Chicken', contribution }],
      26,
    );

    expect(report.plates).toBe(525);
    expect(platesPerExpense(new Decimal(3000), contribution)).toBe(125);
    expect(platesPerExpense(new Decimal(600), contribution)).toBe(25);
    expect(platesPerExpense(new Decimal(8000), contribution)).toBe(333);
    expect(platesPerExpense(new Decimal(1000), contribution)).toBe(42);
  });

  it('supports channel-specific contributions, zero contributions, and target profit', () => {
    expect(
      breakEven(
        new Decimal(12600),
        [{ id: 'delivery', name: 'Delivery', contribution: new Decimal('9.04232') }],
        26,
      ).plates,
    ).toBe(1394);
    expect(
      breakEven(
        new Decimal(12600),
        [{ id: 'loss', name: 'Loss', contribution: new Decimal(-2) }],
        26,
      ).plates,
    ).toBeNull();
    expect(
      breakEven(
        new Decimal(12600),
        [{ id: 'dish', name: 'Dish', contribution: new Decimal(10) }],
        26,
        new Decimal(400),
      ).plates,
    ).toBe(1300);
  });

  it('uses the weighted average of an explicit menu mix', () => {
    const report = breakEven(
      new Decimal(1000),
      [
        { id: 'one', name: 'One', contribution: new Decimal(10), sharePct: '50' },
        { id: 'two', name: 'Two', contribution: new Decimal(20), sharePct: '50' },
      ],
      25,
    );

    expect(report.contributionPerPlate.toString()).toBe('15');
    expect(report.plates).toBe(67);
    expect(report.assumesEqualSales).toBe(false);
  });

  it('uses equal shares for an unconfigured mix and handles currency precision independently', () => {
    const report = breakEven(
      new Decimal(1000),
      [
        { id: 'zero-digit', name: 'Zero', contribution: new Decimal('24.04232') },
        { id: 'three-digit', name: 'Three', contribution: new Decimal('9.04232') },
      ],
      26,
    );

    expect(report.plates).toBe(61);
    expect(report.assumesEqualSales).toBe(true);
    expect(platesPerExpense(new Decimal(3000), new Decimal(0))).toBeNull();
  });

  it('formats reports using both zero- and three-decimal currencies', () => {
    expect(currencyFractionDigits('JPY', 'ja-JP')).toBe(0);
    expect(formatCurrency(new Decimal('1234.567'), 'JPY', 'ja-JP')).toBe(
      new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' }).format(1235),
    );
    expect(currencyFractionDigits('KWD', 'en-US')).toBe(3);
    expect(formatCurrency(new Decimal('1234.567'), 'KWD', 'en-US')).toBe(
      new Intl.NumberFormat('en-US', { style: 'currency', currency: 'KWD' }).format(1234.567),
    );
  });
});
