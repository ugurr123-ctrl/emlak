import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useI18n } from '../../context/I18nContext';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useI18n();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`rounded-xl bg-[#167D70] hover:bg-[#136A5F] text-white font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
          compact ? 'min-h-[36px] px-3 text-xs' : 'min-h-[42px] px-4 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{t('pwa.install')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131E2C] text-[#182230] dark:text-slate-200 font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap ${
            compact ? 'min-h-[36px] px-3 text-xs' : 'min-h-[42px] px-4 text-xs'
          }`}
        >
          <Share className="w-3.5 h-3.5 text-[#167D70] shrink-0" />
          <span>{t('pwa.installIos')}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-sm bg-white dark:bg-[#131E2C] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 pb-safe space-y-4 animate-sheet-up"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#182230] dark:text-white">
                  {t('pwa.iosTitle')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-2 text-[#718096]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2 text-sm text-[#718096] dark:text-slate-300">
                <p>{t('pwa.iosStep1')}</p>
                <p>{t('pwa.iosStep2')}</p>
                <p>{t('pwa.iosStep3')}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#122B40] text-white text-sm font-semibold"
              >
                {t('common.ok')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
