import { describe, expect, it } from 'vitest';

import { getCurrencyOptions } from './currencyOptions';

describe('getCurrencyOptions', () => {
  it('includes the common currencies with names and symbols', () => {
    const options = getCurrencyOptions('USD', 'en-US');
    expect(options[0]).toMatchObject({ code: 'USD' });
    expect(options.find((option) => option.code === 'EUR')?.name).toBeTruthy();
    expect(options.every((option) => /^[A-Z]{3}$/.test(option.code))).toBe(true);
  });

  it('keeps an existing currency that is not in the common list', () => {
    const options = getCurrencyOptions('XOF', 'en-US');
    expect(options.some((option) => option.code === 'XOF')).toBe(true);
    const codes = options.map((option) => option.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('ignores a malformed current code instead of adding it', () => {
    const options = getCurrencyOptions('US', 'en-US');
    expect(options.some((option) => option.code === 'US')).toBe(false);
  });
});
