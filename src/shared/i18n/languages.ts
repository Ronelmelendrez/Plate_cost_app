export const APP_LANGUAGE_CODES = ['en', 'tl'] as const;

export type AppLanguage = (typeof APP_LANGUAGE_CODES)[number];

export const APP_LANGUAGES: readonly {
  code: AppLanguage;
  labelKey: string;
}[] = [
  { code: 'en', labelKey: 'settings.english' },
  { code: 'tl', labelKey: 'settings.tagalog' },
];

export function isAppLanguage(value: unknown): value is AppLanguage {
  return APP_LANGUAGE_CODES.some((code) => code === value);
}

export function languageFromLocale(locale: string): AppLanguage {
  const language = locale.toLowerCase().split('-')[0];
  return language === 'tl' || language === 'fil' ? 'tl' : 'en';
}
