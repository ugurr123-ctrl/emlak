import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  APPOINTMENT_TYPE_I18N,
  CATEGORY_I18N,
  CUSTOMER_STATUS_I18N,
  CUSTOMER_TYPE_I18N,
  DASHBOARD_SECTION_I18N,
  LANGUAGE_MAP,
  LanguageCode,
  LanguageMeta,
  ROLE_I18N,
  STATUS_I18N,
  SUPPORTED_LANGUAGES,
  TRANSACTION_I18N,
  TranslationKey,
  UI_TRANSLATIONS,
} from '../i18n/translations';
import {
  AppointmentType,
  CustomerStatus,
  CustomerType,
  DashboardSectionConfig,
  PropertyCategory,
  PropertyStatus,
  TransactionType,
  UserRole,
} from '../types/crm';

const STORAGE_KEY = 'mulkpro_language';

function detectInitialLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as LanguageCode | null;
    if (saved && saved in LANGUAGE_MAP) return saved;
  } catch {
    // ignore storage access issues
  }
  return 'tr';
}

interface I18nContextValue {
  lang: LanguageCode;
  languageInfo: LanguageMeta;
  languages: LanguageMeta[];
  locale: string;
  dir: 'ltr' | 'rtl';
  setLang: (code: LanguageCode) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  categoryLabel: (c: PropertyCategory) => string;
  transactionLabel: (tx: TransactionType) => string;
  statusLabel: (s: PropertyStatus) => string;
  appointmentTypeLabel: (t: AppointmentType) => string;
  customerTypeLabel: (ct: CustomerType) => string;
  customerStatusLabel: (cs: CustomerStatus) => string;
  roleLabel: (r: UserRole) => string;
  dashboardSectionLabel: (id: DashboardSectionConfig['id']) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<LanguageCode>(detectInitialLanguage);

  const languageInfo = LANGUAGE_MAP[lang] || LANGUAGE_MAP.tr;

  useEffect(() => {
    document.documentElement.lang = languageInfo.code;
    document.documentElement.dir = languageInfo.dir;
  }, [languageInfo]);

  const setLang = useCallback((code: LanguageCode) => {
    if (!(code in LANGUAGE_MAP)) return;
    setLangState(code);
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // ignore
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>): string => {
      const dict = UI_TRANSLATIONS[lang] || UI_TRANSLATIONS.tr;
      let text = dict[key] ?? UI_TRANSLATIONS.tr[key] ?? key;
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
      }
      return text;
    },
    [lang]
  );

  return (
    <I18nContext.Provider
      value={{
        lang,
        languageInfo,
        languages: SUPPORTED_LANGUAGES,
        locale: languageInfo.locale,
        dir: languageInfo.dir,
        setLang,
        t,
        categoryLabel: (c) => CATEGORY_I18N[lang][c] || CATEGORY_I18N.tr[c],
        transactionLabel: (tx) => TRANSACTION_I18N[lang][tx] || TRANSACTION_I18N.tr[tx],
        statusLabel: (s) => STATUS_I18N[lang][s] || STATUS_I18N.tr[s],
        appointmentTypeLabel: (a) => APPOINTMENT_TYPE_I18N[lang][a] || APPOINTMENT_TYPE_I18N.tr[a],
        customerTypeLabel: (ct) => CUSTOMER_TYPE_I18N[lang][ct] || CUSTOMER_TYPE_I18N.tr[ct],
        customerStatusLabel: (cs) => CUSTOMER_STATUS_I18N[lang][cs] || CUSTOMER_STATUS_I18N.tr[cs],
        roleLabel: (r) => ROLE_I18N[lang][r] || ROLE_I18N.tr[r],
        dashboardSectionLabel: (id) =>
          DASHBOARD_SECTION_I18N[lang][id] || DASHBOARD_SECTION_I18N.tr[id],
      }}
    >
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
