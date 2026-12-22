import React, { useEffect, useRef, useState } from 'react';
import { Check, Globe } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';

export const LanguageSwitcher: React.FC = () => {
  const { lang, languageInfo, languages, setLang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t('nav.language')}
        className="min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-bold text-[#182230] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700 transition-colors"
      >
        <Globe className="w-4 h-4 text-[#167D70]" />
        <span>{languageInfo.shortLabel}</span>
      </button>

      {open && (
        <div className="absolute end-0 mt-1.5 w-44 rounded-2xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800 shadow-xl p-1.5 z-50">
          {languages.map((item) => {
            const active = item.code === lang;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => {
                  setLang(item.code);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#122B40] text-white dark:bg-[#167D70]'
                    : 'text-[#182230] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="font-mono-num text-[10px] opacity-75 w-5 text-start">
                    {item.shortLabel}
                  </span>
                  <span>{item.nativeName}</span>
                </span>
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
