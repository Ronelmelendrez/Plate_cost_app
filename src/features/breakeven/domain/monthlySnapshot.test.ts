import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';

import { calculateMonthlyNeeded } from './monthlySnapshot';

describe('calculateMonthlyNeeded', () => {
  it('divides expenses plus target profit by the average contribution', () => {
    const result = calculateMonthlyNeeded({
      monthlyExpenses: new Decimal(1000),
      targetProfit: new Decimal(500),
      contributions: [
        { id: 'a', name: 'A', contribution: new Decimal(10) },
        { id: 'b', name: 'B', contribution: new Decimal(20) },
      ],
      daysOpen: 25,
    });
    // Equal sales: average contribution 15, needed 1500 -> 100 plates.
    expect(result.monthlyNeeded.toNumber()).toBe(1500);
    expect(result.contributionPerPlate.toNumber()).toBe(15);
    expect(result.platesNeeded).toBe(100);
    expect(result.platesPerDay?.toNumber()).toBe(4);
  });

  it('rounds plates needed up and returns null without positive contributions', () => {
    const rounded = calculateMonthlyNeeded({
      monthlyExpenses: new Decimal(100),
      targetProfit: new Decimal(0),
      contributions: [{ id: 'a', name: 'A', contribution: new Decimal(3) }],
      daysOpen: 26,
    });
    expect(rounded.platesNeeded).toBe(34);

    const none = calculateMonthlyNeeded({
      monthlyExpenses: new Decimal(100),
      targetProfit: new Decimal(0),
      contributions: [],
      daysOpen: 26,
    });
    expect(none.platesNeeded).toBeNull();
    expect(none.platesPerDay).toBeNull();
  });

  it('needs no plates when there are no costs to cover', () => {
    const result = calculateMonthlyNeeded({
      monthlyExpenses: new Decimal(0),
      targetProfit: new Decimal(0),
      contributions: [{ id: 'a', name: 'A', contribution: new Decimal(5) }],
      daysOpen: 26,
    });
    expect(result.platesNeeded).toBe(0);
  });
});
