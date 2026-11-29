import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';

import {
  calculateSuggestedPrice,
  isSuggestedPriceTight,
  type SuggestedPriceInput,
} from './suggestedPrice';

const suggestedPriceInput: SuggestedPriceInput = {
  costPerPortion: new Decimal('25.95768'),
  targetMarginPct: '65',
  commissionPct: '0',
  paymentFeePct: '0',
  taxPct: '0',
  fractionDigits: 2,
  pricesIncludeTax: false,
  feesOnTaxIncludedPrice: false,
  roundingRule: 'ending-nines',
};

describe('suggested price calculations', () => {
  it('warns when delivery commission leaves only 5% of price for recipe cost', () => {
    const result = calculateSuggestedPrice({
      ...suggestedPriceInput,
      commissionPct: '30',
    });

    expect(result.kind).toBe('suggested');
    if (result.kind !== 'suggested') {
      return;
    }

    expect(result.costSharePct.eq(5)).toBe(true);
    expect(result.price.eq('519.99')).toBe(true);
    expect(result.priceMinor).toBe(51999);
    expect(isSuggestedPriceTight(result)).toBe(true);
  });

  it('does not warn when more than 5% of the price remains for recipe cost', () => {
    const result = calculateSuggestedPrice({
      ...suggestedPriceInput,
      targetMarginPct: '64',
      commissionPct: '30',
    });

    expect(result.kind).toBe('suggested');
    if (result.kind !== 'suggested') {
      return;
    }

    expect(result.costSharePct.eq(6)).toBe(true);
    expect(isSuggestedPriceTight(result)).toBe(false);
  });

  it('reports recipe-cost share against the tax-included selling price', () => {
    const result = calculateSuggestedPrice({
      ...suggestedPriceInput,
      commissionPct: '30',
      taxPct: '12',
      pricesIncludeTax: true,
      feesOnTaxIncludedPrice: true,
    });

    expect(result.kind).toBe('suggested');
    if (result.kind !== 'suggested') {
      return;
    }

    expect(result.costSharePct.eq('1.25')).toBe(true);
  });

  it.each(['35', '36'])(
    'rejects a target plus commission totaling %s%% or more',
    (commissionPct) => {
      const result = calculateSuggestedPrice({
        ...suggestedPriceInput,
        commissionPct,
      });

      expect(result.kind).toBe('impossible');
    },
  );
});
