import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { en } from './en';
import type { Locale, TranslationDictionary, TranslationKey } from './types';
import { uk } from './uk';

const DICTIONARIES: Record<Locale, TranslationDictionary> = {
  uk,
  en,
};

export interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function resolveKey(dict: TranslationDictionary, key: string): string {
  const segments = key.split('.');
  let current: unknown = dict;
  for (const segment of segments) {
    if (current && typeof current === 'object' && segment in current) {
      current = (current as Record<string, unknown>)[segment];
    } else {
      return key;
    }
  }
  return typeof current === 'string' ? current : key;
}

export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  const template = resolveKey(DICTIONARIES[locale], key);
  if (!params) return template;
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, token: string) => {
    return Object.prototype.hasOwnProperty.call(params, token)
      ? String(params[token])
      : match;
  });
}

interface I18nProviderProps {
  locale: Locale;
  onChangeLocale: (locale: Locale) => void;
  children: React.ReactNode;
}

export const I18nProvider: React.FC<I18nProviderProps> = ({
  locale,
  onChangeLocale,
  children,
}) => {
  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale: onChangeLocale,
      t,
    }),
    [locale, onChangeLocale, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside <I18nProvider>');
  }
  return ctx;
}
