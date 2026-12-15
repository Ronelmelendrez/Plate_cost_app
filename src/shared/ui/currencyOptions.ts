import { currencyAffixes } from '@core/costing/money';

// Common ISO 4217 codes offered in the picker. The currently saved code is
// always included (see getCurrencyOptions), so an existing setting outside
// this list still displays and can be kept.
const CURRENCY_CODES = [
  'USD',
  'EUR',
  'PHP',
  'GBP',
  'JPY',
  'AUD',
  'CAD',
  'CHF',
  'CNY',
  'HKD',
  'NZD',
  'SGD',
  'INR',
  'KRW',
  'BRL',
  'MXN',
  'ZAR',
  'AED',
  'SAR',
  'KWD',
  'QAR',
  'THB',
  'MYR',
  'IDR',
  'VND',
  'TRY',
  'PLN',
  'SEK',
  'NOK',
  'DKK',
  'CZK',
  'HUF',
  'RON',
  'BGN',
  'ILS',
  'EGP',
  'NGN',
  'KES',
  'CLP',
  'COP',
  'PEN',
  'ARS',
] as const;

export interface CurrencyOption {
  code: string;
  name: string;
  symbol: string;
}

export function getCurrencyOptions(currentCode: string, locale: string): CurrencyOption[] {
  const codes: string[] = [...CURRENCY_CODES];
  const current = currentCode.toUpperCase();
  if (/^[A-Z]{3}$/.test(current) && !codes.includes(current)) {
    codes.unshift(current);
  }
  return codes.map((code) => ({
    code,
    name: currencyName(code, locale),
    symbol: currencySymbol(code, locale),
  }));
}

function currencyName(code: string, locale: string) {
  try {
    return new Intl.DisplayNames([locale], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}

function currencySymbol(code: string, locale: string) {
  try {
    return currencyAffixes(code, locale).prefix || code;
  } catch {
    return code;
  }
}
