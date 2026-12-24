import {useCloudSession} from './services/cloudSession';
import {isOfficeViewer} from './services/cloudSync';
import {OfficeReadOnlyWorkspace} from './components/cloud/OfficeReadOnlyWorkspace';
import {isNativeIOS} from './services/nativePlatform';
import {installNativeReminderListener} from './services/nativeReminders';
import React, { useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { I18nProvider, useI18n } from './context/I18nContext';
import { CRMProvider, useCRM } from './context/CRMContext';
import { AppShell } from './components/layout/AppShell';
import { HomeDashboard } from './components/home/HomeDashboard';
import { PortfolioView } from './components/property/PortfolioView';
import { PropertyDetail } from './components/property/PropertyDetail';
import { PropertyWizard } from './components/property/PropertyWizard';
import { CustomerCRM, CustomerFormModal } from './components/customer/CustomerCRM';
import { AppointmentFormModal } from './components/calendar/CalendarView';
import { MenuAndSettings } from './components/menu/MenuAndSettings';
import { OnboardingFlow } from './components/onboarding/OnboardingFlow';
import { initServiceWorker } from './services/pushNotifications';
import { LocationPermissionPrompt } from './components/map/LocationPermissionPrompt';
import { CloudAccountGate, CloudSyncBar } from './components/cloud/CloudAccountGate';

function CRMWorkspaceRouter() {
  const viewer=isOfficeViewer(useCloudSession().account);
  const { t } = useI18n();
  const {
    ready,
    isLocked,
    onboardingOpen,
    setOnboardingOpen,
    completeOnboarding,
    activeTab,
    setActiveTab,
    setMenuSubView,
    selectedPropertyId,
    wizardState,
    quickCustomerModalOpen,
    setQuickCustomerModalOpen,
    quickAppointmentModalOpen,
    setQuickAppointmentModalOpen,
  } = useCRM();

  // Handle opening directly to Calendar from OS notification tap
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'calendar') {
      setOnboardingOpen(false);
      setActiveTab('menu');
      setMenuSubView('calendar');
      window.history.replaceState({}, '', window.location.pathname);
    }

    if(isNativeIOS()){const listener=installNativeReminderListener(()=>{setOnboardingOpen(false);setActiveTab('menu');setMenuSubView('calendar');});return ()=>{void listener.then(h=>h.remove()).catch(()=>{});};}
    if ('serviceWorker' in navigator) {
      const onSwMessage = (event: MessageEvent) => {
        if (event.data?.type === 'OPEN_CALENDAR') {
          setOnboardingOpen(false);
          setActiveTab('menu');
          setMenuSubView('calendar');
        }
      };
      navigator.serviceWorker.addEventListener('message', onSwMessage);
      return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
    }
  }, [setActiveTab, setMenuSubView, setOnboardingOpen]);

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA] dark:bg-[#0B131E]">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-[#122B40] text-white font-display font-bold flex items-center justify-center mx-auto">
            MP
          </div>
          <p className="text-sm font-medium text-[#718096]">{t('common.loadingDb')}</p>
        </div>
      </div>
    );
  }

  if(viewer)return <OfficeReadOnlyWorkspace/>;

  return (
    <>
      <AppShell>
        {activeTab === 'home' && <HomeDashboard />}
        {activeTab === 'portfolios' &&
          (selectedPropertyId ? (
            <PropertyDetail propertyId={selectedPropertyId} />
          ) : (
            <PortfolioView />
          ))}
        {activeTab === 'customers' && <CustomerCRM />}
        {activeTab === 'menu' && <MenuAndSettings />}
      </AppShell>

      {!isLocked && wizardState.open && <PropertyWizard />}

      <CustomerFormModal
        open={!isLocked && quickCustomerModalOpen}
        onClose={() => setQuickCustomerModalOpen(false)}
      />

      <AppointmentFormModal
        open={!isLocked && quickAppointmentModalOpen}
        onClose={() => setQuickAppointmentModalOpen(false)}
      />

      {onboardingOpen && !isLocked && <OnboardingFlow onComplete={completeOnboarding} />}
    </>
  );
}

function AppWithMaps() {
  const viewer=isOfficeViewer(useCloudSession().account);
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
  const { lang } = useI18n();
  const [mapsQuotaReached, setMapsQuotaReached] = useState(false);

  useEffect(() => {
    initServiceWorker();
  }, []);

  useEffect(() => {
    const onQuota = () => setMapsQuotaReached(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const appTree = (
    <CRMProvider>
      <CloudSyncBar/>
      {!viewer&&<LocationPermissionPrompt/>}
      {mapsQuotaReached && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <CRMWorkspaceRouter />
    </CRMProvider>
  );

  if (!apiKey) {
    return appTree;
  }

  return (
    <APIProvider apiKey={apiKey} language={lang} region="TR">
      {appTree}
    </APIProvider>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <CloudAccountGate><AppWithMaps /></CloudAccountGate>
    </I18nProvider>
  );
}
