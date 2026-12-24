import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bell,
  BellRing,
  Building2,
  Check,
  Globe,
  MapPin,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useI18n } from '../../context/I18nContext';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface OnboardingFlowProps {
  onComplete: () => void;
}

const TOTAL_STEPS = 3;

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({ onComplete }) => {
  const {
    agency,
    hasDemoData,
    updateAgency,
    loadDemoWorkspace,
    pushStatus,
    pushBusy,
    enablePushAlerts,
  } = useCRM();
  const { t, lang, setLang, languages, dir } = useI18n();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [agencyName, setAgencyName] = useState(agency.agencyName || 'MülkPro Gayrimenkul');
  const [advisorName, setAdvisorName] = useState(agency.advisorName || 'Danışman');
  const [finishing, setFinishing] = useState(false);

  const persistProfile = async () => {
    const cleanAgency = agencyName.trim() || agency.agencyName;
    const cleanAdvisor = advisorName.trim() || agency.advisorName;
    if (cleanAgency !== agency.agencyName || cleanAdvisor !== agency.advisorName) {
      await updateAgency({ agencyName: cleanAgency, advisorName: cleanAdvisor });
    }
  };

  const handleFinish = async (withDemo: boolean) => {
    setFinishing(true);
    try {
      await persistProfile();
      if (withDemo && !hasDemoData) {
        await loadDemoWorkspace();
      }
      onComplete();
    } finally {
      setFinishing(false);
    }
  };

  const features = [
    {
      icon: Building2,
      title: t('onboard.f1Title'),
      desc: t('onboard.f1Desc'),
    },
    {
      icon: MapPin,
      title: t('onboard.f2Title'),
      desc: t('onboard.f2Desc'),
    },
    {
      icon: BellRing,
      title: t('onboard.f3Title'),
      desc: t('onboard.f3Desc'),
    },
    {
      icon: BarChart3,
      title: t('onboard.f4Title'),
      desc: t('onboard.f4Desc'),
    },
  ];

  const NextIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;
  const PrevIcon = dir === 'rtl' ? ArrowRight : ArrowLeft;

  return (
    <div className="fixed inset-0 z-50 bg-[#F5F7FA] dark:bg-[#0B131E] text-[#182230] dark:text-slate-100 flex flex-col overflow-y-auto">
      {/* Top Bar */}
      <header className="shrink-0 bg-white/90 dark:bg-[#131E2C]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 pt-safe">
        <div className="max-w-4xl mx-auto h-14 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/pwa-192x192.png"
              alt="MülkPro"
              className="w-8 h-8 rounded-lg shrink-0"
            />
            <span className="text-base font-display font-bold tracking-tight text-[#122B40] dark:text-white whitespace-nowrap">
              MülkPro
            </span>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-xs font-mono-num text-[#718096] dark:text-slate-400 whitespace-nowrap">
              {t('onboard.stepCount', { current: step, total: TOTAL_STEPS })}
            </span>
            <button
              type="button"
              onClick={() => handleFinish(false)}
              className="min-h-[36px] px-3 rounded-lg text-xs font-semibold text-[#718096] dark:text-slate-300 hover:text-[#182230] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {t('onboard.skip')}
            </button>
          </div>
        </div>

        {/* Thin Architectural Progress Track */}
        <div className="h-0.5 w-full bg-slate-200/70 dark:bg-slate-800">
          <div
            className="h-full bg-[#167D70] transition-all duration-300 ease-out"
            style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
          />
        </div>
      </header>

      {/* Center Stage */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-3xl space-y-8">
          {/* STEP 1: Welcome + 8-Language Selection */}
          {step === 1 && (
            <div className="space-y-8">
              <div className="text-center max-w-xl mx-auto space-y-3">
                <div className="w-16 h-16 rounded-2xl bg-[#122B40] dark:bg-[#167D70] mx-auto flex items-center justify-center shadow-sm">
                  <img src="/pwa-192x192.png" alt="MülkPro" className="w-12 h-12 rounded-xl" />
                </div>
                <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight text-[#182230] dark:text-white text-balance">
                  {t('onboard.welcomeTitle')}
                </h1>
                <p className="text-sm sm:text-base text-[#718096] dark:text-slate-400 leading-relaxed">
                  {t('onboard.welcomeSub')}
                </p>
              </div>

              <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <Globe className="w-4 h-4 text-[#167D70] shrink-0" />
                  <h2 className="text-sm font-bold text-[#182230] dark:text-white">
                    {t('onboard.chooseLang')}
                  </h2>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {languages.map((item) => {
                    const active = item.code === lang;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => setLang(item.code)}
                        className={`min-h-[46px] px-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                          active
                            ? 'bg-[#122B40] dark:bg-[#167D70] text-white border-transparent'
                            : 'bg-slate-50/60 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 text-[#182230] dark:text-slate-200 hover:border-[#167D70]/60'
                        }`}
                      >
                        <span className="truncate">
                          <span className="font-mono-num opacity-75 me-1.5">{item.shortLabel}</span>
                          {item.nativeName}
                        </span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Core Capabilities Showcase */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="text-center max-w-xl mx-auto space-y-2">
                <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#182230] dark:text-white text-balance">
                  {t('onboard.featuresTitle')}
                </h1>
                <p className="text-sm text-[#718096] dark:text-slate-400 leading-relaxed">
                  {t('onboard.featuresSub')}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {features.map((feat, idx) => {
                  const Icon = feat.icon;
                  return (
                    <div
                      key={feat.title}
                      className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="w-10 h-10 rounded-xl bg-[#122B40]/8 dark:bg-[#167D70]/20 text-[#122B40] dark:text-teal-300 flex items-center justify-center">
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-xs font-mono-num text-[#718096] dark:text-slate-500">
                          0{idx + 1}
                        </span>
                      </div>
                      <h2 className="text-base font-bold text-[#182230] dark:text-white">
                        {feat.title}
                      </h2>
                      <p className="text-xs sm:text-sm text-[#718096] dark:text-slate-400 leading-relaxed">
                        {feat.desc}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 3: Quick Agency, Theme & Push Setup */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="text-center max-w-xl mx-auto space-y-2">
                <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#182230] dark:text-white text-balance">
                  {t('onboard.setupTitle')}
                </h1>
                <p className="text-sm text-[#718096] dark:text-slate-400 leading-relaxed">
                  {t('onboard.setupSub')}
                </p>
              </div>

              <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
                {/* Agency & Advisor */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#718096] dark:text-slate-400 mb-1.5">
                      {t('onboard.agencyLabel')}
                    </label>
                    <input
                      type="text"
                      value={agencyName}
                      onChange={(e) => setAgencyName(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#182230] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#167D70]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#718096] dark:text-slate-400 mb-1.5">
                      {t('onboard.advisorLabel')}
                    </label>
                    <input
                      type="text"
                      value={advisorName}
                      onChange={(e) => setAdvisorName(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#182230] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#167D70]"
                    />
                  </div>
                </div>

                {/* Theme Switcher */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-[#718096] dark:text-slate-400">
                    {t('onboard.themeLabel')}
                  </span>
                  <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => updateAgency({ theme: 'light' })}
                      className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                        agency.theme === 'light'
                          ? 'bg-white text-[#122B40] shadow-xs'
                          : 'text-[#718096] dark:text-slate-400'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>{t('nav.lightTheme')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateAgency({ theme: 'dark' })}
                      className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                        agency.theme === 'dark'
                          ? 'bg-[#167D70] text-white shadow-xs'
                          : 'text-[#718096] dark:text-slate-400'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span>{t('nav.darkTheme')}</span>
                    </button>
                  </div>
                </div>

                {/* Closed-App Background Notifications Quick Toggle */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    {pushStatus.subscribed ? (
                      <BellRing className="w-4 h-4 text-[#167D70] mt-0.5 shrink-0" />
                    ) : (
                      <Bell className="w-4 h-4 text-[#718096] mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#182230] dark:text-white">
                        {t('onboard.pushLabel')}
                      </p>
                      <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
                        {pushStatus.subscribed
                          ? t('push.activeDesc')
                          : pushStatus.needsIosInstall
                            ? t('push.iosInstallDesc')
                            : t('push.inactiveDesc')}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {pushStatus.subscribed ? (
                      <span className="text-xs font-semibold text-[#16A34A] flex items-center gap-1">
                        <Check className="w-4 h-4" />
                        <span>{t('common.ok')}</span>
                      </span>
                    ) : pushStatus.supported && !pushStatus.needsIosInstall ? (
                      <button
                        type="button"
                        disabled={pushBusy || pushStatus.permission === 'denied'}
                        onClick={enablePushAlerts}
                        className="min-h-[40px] px-4 rounded-xl bg-[#167D70] text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                      >
                        {t('push.enableBtn')}
                      </button>
                    ) : (
                      <PWAInstallButton />
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Footer Navigation Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div>
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                  className="min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131E2C] text-sm font-semibold text-[#182230] dark:text-slate-200 flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <PrevIcon className="w-4 h-4" />
                  <span>{t('onboard.prev')}</span>
                </button>
              )}
            </div>

            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
                className="min-h-[46px] px-6 rounded-xl bg-[#122B40] dark:bg-[#167D70] text-white text-sm font-semibold flex items-center gap-2 hover:opacity-95 transition-opacity"
              >
                <span>{t('onboard.next')}</span>
                <NextIcon className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={finishing}
                  onClick={() => handleFinish(true)}
                  className="min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131E2C] text-sm font-semibold text-[#182230] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4 text-[#167D70]" />
                  <span>{t('onboard.startWithDemo')}</span>
                </button>
                <button
                  type="button"
                  disabled={finishing}
                  onClick={() => handleFinish(false)}
                  className="min-h-[46px] px-6 rounded-xl bg-[#167D70] text-white text-sm font-semibold flex items-center gap-2 hover:opacity-95 disabled:opacity-50"
                >
                  <span>{t('onboard.startClean')}</span>
                  <NextIcon className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
