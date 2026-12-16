import { describe, expect, it } from 'vitest';

import { APP_LANGUAGES, isAppLanguage, languageFromLocale } from './languages';

describe('app languages', () => {
  it('supports English and Tagalog only', () => {
    expect(APP_LANGUAGES.map((language) => language.code)).toEqual(['en', 'tl']);
    expect(isAppLanguage('en')).toBe(true);
    expect(isAppLanguage('tl')).toBe(true);
    expect(isAppLanguage('es')).toBe(false);
    expect(isAppLanguage(undefined)).toBe(false);
  });

  it('detects Tagalog from a device locale', () => {
    expect(languageFromLocale('tl-PH')).toBe('tl');
    expect(languageFromLocale('fil-PH')).toBe('tl');
    expect(languageFromLocale('en-US')).toBe('en');
  });
});
