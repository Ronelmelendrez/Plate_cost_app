import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';

import { calculateChannelPricing } from './channelPricing';

const pricing = {
  costPerPortion: new Decimal('25.95768'),
  priceMinor: 5000,
  fractionDigits: 2,
  commissionPct: '0',
  paymentFeePct: '0',
  pricesIncludeTax: false,
  taxPct: '0',
  feesOnTaxIncludedPrice: true,
};

describe('channel pricing', () => {
  it('calculates the 48.1% no-fee margin for the fried chicken example', () => {
    const result = calculateChannelPricing(pricing);

    expect(result.profit.eq(new Decimal('24.04232'))).toBe(true);
    expect(result.marginPct.eq(new Decimal('48.08464'))).toBe(true);
  });

  it('charges a 30% delivery commission against the selling price', () => {
    const result = calculateChannelPricing({
      ...pricing,
      commissionPct: '30',
    });

    expect(result.fees.eq(15)).toBe(true);
    expect(result.profit.eq(new Decimal('9.04232'))).toBe(true);
    expect(result.marginPct.eq(new Decimal('18.08464'))).toBe(true);
  });
});
