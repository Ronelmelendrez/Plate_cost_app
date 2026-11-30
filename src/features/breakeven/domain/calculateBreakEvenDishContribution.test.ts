import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';

import type { RecipeCostInput } from '@core/costing/costEngine';
import { calculateBreakEvenDishContribution } from './calculateBreakEvenDishContribution';

const recipe: RecipeCostInput = {
  id: 'dish',
  isSubRecipe: false,
  portions: 1,
  batchYieldQuantity: '1',
  batchYieldUnit: 'portion',
  laborMinutes: '0',
  laborRateMinor: 0,
  overheadMode: 'none',
  overheadValue: '0',
  channelIds: ['dine-in'],
  items: [{
    id: 'flour-line',
    kind: 'ingredient',
    name: 'Flour',
    quantity: '1',
    unit: 'cup',
    ingredient: {
      id: 'flour',
      name: 'Flour',
      purchaseUnit: 'kg',
      purchaseQuantity: '1',
      purchasePriceMinor: 1000,
      usableYieldPct: '100',
      conversions: [],
    },
  }],
  packaging: [],
};

const commonInput = {
  recipe,
  channelId: 'dine-in',
  channel: { commissionPct: '0', paymentFeePct: '0' },
  priceMinor: 1000,
  fractionDigits: 2,
  wastePct: '0',
  unitSizes: { cupMl: '240', tablespoonMl: '15' },
  settings: {
    pricesIncludeTax: false,
    taxPct: '0',
    feesOnTaxIncludedPrice: false,
  },
};

describe('calculateBreakEvenDishContribution', () => {
  it('marks a dish with incompatible ingredient units for exclusion instead of throwing', () => {
    expect(calculateBreakEvenDishContribution(commonInput)).toEqual({
      kind: 'invalidUnits',
    });
  });

  it('calculates contribution for a dish with compatible ingredient units', () => {
    const compatibleRecipe: RecipeCostInput = {
      ...recipe,
      items: [{ ...recipe.items[0]!, quantity: '100', unit: 'g' }],
    };
    const result = calculateBreakEvenDishContribution({
      ...commonInput,
      recipe: compatibleRecipe,
    });

    expect(result.kind).toBe('valid');
    if (result.kind === 'valid') {
      expect(result.contribution.eq(new Decimal(9))).toBe(true);
    }
  });

  it('continues to throw for non-unit calculation errors', () => {
    expect(() =>
      calculateBreakEvenDishContribution({
        ...commonInput,
        recipe: { ...recipe, items: [] },
        wastePct: 'invalid',
      }),
    ).toThrow();
  });
});
