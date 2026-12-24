import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AgencyProfile,
  AppointmentRecord,
  CustomerRecord,
  MainTab,
  MenuSubView,
  OwnerRecord,
  PropertyDraftRecord,
  PropertyFilterState,
  PropertyRecord,
  QuickNoteRecord,
  SavedFilterRecord,
  SyncQueueItem,
} from '../types/crm';
import {
  DEFAULT_AGENCY_ID,
  createDefaultAgency,
  enqueueSync,
  getDb,
  scopedStorageKey,
  hashPin,
  loadAgencyWorkspace,
} from '../db/indexedDb';
import { clearDemoData, seedOptInDemoData } from '../services/demoData';
import { generateId } from '../constants/catalog';
import { useI18n } from './I18nContext';
import {useCloudSession} from '../services/cloudSession';
import {isOfficeStaff,isOfficeViewer} from '../services/cloudSync';
import {
  PushStatusInfo,
  disableBackgroundPush,
  enableBackgroundPush,
  getPushStatus,
  sendTestBackgroundPush,
  showServiceWorkerNotification,
  syncAppointmentRemindersToServer,
} from '../services/pushNotifications';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'info' | 'warning' | 'error';
  undoAction?: () => Promise<void>;
}

interface CRMContextValue {
  ready: boolean;
  isOnline: boolean;
  agency: AgencyProfile;
  agencies: AgencyProfile[];
  properties: PropertyRecord[]; // non-deleted
  trashedProperties: PropertyRecord[];
  owners: OwnerRecord[];
  customers: CustomerRecord[]; // non-deleted
  trashedCustomers: CustomerRecord[];
  appointments: AppointmentRecord[]; // non-deleted
  quickNotes: QuickNoteRecord[];
  savedFilters: SavedFilterRecord[];
  drafts: PropertyDraftRecord[];
  syncQueue: SyncQueueItem[];
  hasDemoData: boolean;

  // Navigation
  activeTab: MainTab;
  setActiveTab: (tab: MainTab) => void;
  menuSubView: MenuSubView;
  setMenuSubView: (view: MenuSubView) => void;
  selectedPropertyId: string | null;
  setSelectedPropertyId: (id: string | null) => void;
  selectedCustomerId: string | null;
  setSelectedCustomerId: (id: string | null) => void;
  portfolioFilterPreset: Partial<PropertyFilterState> | null;
  setPortfolioFilterPreset: (preset: Partial<PropertyFilterState> | null) => void;
  openPortfoliosWithFilter: (preset: Partial<PropertyFilterState>) => void;

  // Modals / Sheets
  addSheetOpen: boolean;
  setAddSheetOpen: (open: boolean) => void;
  wizardState: {
    open: boolean;
    mode: 'quick' | 'detailed';
    draftId?: string;
    editPropertyId?: string;
    initialStep?: number;
  };
  openPropertyWizard: (opts: {
    mode: 'quick' | 'detailed';
    draftId?: string;
    editPropertyId?: string;
    initialStep?: number;
  }) => void;
  closePropertyWizard: () => void;
  quickCustomerModalOpen: boolean;
  setQuickCustomerModalOpen: (open: boolean) => void;
  quickAppointmentModalOpen: boolean;
  setQuickAppointmentModalOpen: (open: boolean) => void;
  quickNoteModalOpen: boolean;
  setQuickNoteModalOpen: (open: boolean) => void;

  // App Lock
  isLocked: boolean;
  unlockWithPin: (pin: string) => Promise<boolean>;
  lockApp: () => void;

  // First-Load Onboarding
  onboardingOpen: boolean;
  setOnboardingOpen: (open: boolean) => void;
  completeOnboarding: () => void;

  // Background Push Notifications (Closed-App Appointment Alerts)
  pushStatus: PushStatusInfo;
  pushBusy: boolean;
  syncedReminderCount: number;
  enablePushAlerts: () => Promise<void>;
  disablePushAlerts: () => Promise<void>;
  sendTestPushAlert: () => Promise<void>;

  // CRUD
  refreshWorkspace: () => Promise<void>;
  updateAgency: (patch: Partial<AgencyProfile>) => Promise<void>;
  switchAgency: (agencyId: string) => Promise<void>;
  createNewAgency: (name: string, advisorName: string) => Promise<void>;

  saveProperty: (prop: PropertyRecord) => Promise<void>;
  softDeleteProperty: (id: string) => Promise<void>;
  restoreProperty: (id: string) => Promise<void>;
  permanentlyDeleteProperty: (id: string) => Promise<void>;
  toggleFavoriteProperty: (id: string) => Promise<void>;

  saveOwner: (owner: OwnerRecord) => Promise<void>;

  saveCustomer: (cust: CustomerRecord) => Promise<void>;
  softDeleteCustomer: (id: string) => Promise<void>;
  restoreCustomer: (id: string) => Promise<void>;
  permanentlyDeleteCustomer: (id: string) => Promise<void>;

  saveAppointment: (appt: AppointmentRecord) => Promise<void>;
  deleteAppointment: (id: string) => Promise<void>;

  addQuickNote: (content: string, propertyId?: string, customerId?: string) => Promise<void>;
  deleteQuickNote: (id: string) => Promise<void>;

  saveFilter: (filter: SavedFilterRecord) => Promise<void>;
  deleteSavedFilter: (id: string) => Promise<void>;

  saveDraft: (draft: PropertyDraftRecord) => Promise<void>;
  deleteDraft: (id: string) => Promise<void>;

  loadDemoWorkspace: () => Promise<void>;
  removeDemoWorkspace: () => Promise<void>;

  // Toast
  toast: ToastMessage | null;
  showToast: (text: string, tone?: ToastMessage['tone'], undoAction?: () => Promise<void>) => void;
  dismissToast: () => void;
}

const CRMContext = createContext<CRMContextValue | null>(null);

const ACTIVE_AGENCY_KEY = 'mulkpro_active_agency_id';
const ONBOARDING_DONE_KEY = 'mulkpro_onboarding_done';

export const CRMProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {account}=useCloudSession();
  const staff=isOfficeStaff(account),viewer=isOfficeViewer(account);
  const [ready, setReady] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [activeAgencyId, setActiveAgencyId] = useState<string>(() => {
    return localStorage.getItem(scopedStorageKey(ACTIVE_AGENCY_KEY)) || DEFAULT_AGENCY_ID;
  });

  const [agency, setAgency] = useState<AgencyProfile>(() => createDefaultAgency(DEFAULT_AGENCY_ID));
  const [agencies, setAgencies] = useState<AgencyProfile[]>([]);
  const [allProperties, setAllProperties] = useState<PropertyRecord[]>([]);
  const [owners, setOwners] = useState<OwnerRecord[]>([]);
  const [allCustomers, setAllCustomers] = useState<CustomerRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [quickNotes, setQuickNotes] = useState<QuickNoteRecord[]>([]);
  const [savedFilters, setSavedFilters] = useState<SavedFilterRecord[]>([]);
  const [drafts, setDrafts] = useState<PropertyDraftRecord[]>([]);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);

  // Navigation & UI
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [menuSubView, setMenuSubView] = useState<MenuSubView>('hub');
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [portfolioFilterPreset, setPortfolioFilterPreset] =
    useState<Partial<PropertyFilterState> | null>(null);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [wizardState, setWizardState] = useState<{
    open: boolean;
    mode: 'quick' | 'detailed';
    draftId?: string;
    editPropertyId?: string;
    initialStep?: number;
  }>({ open: false, mode: 'detailed' });
  const [quickCustomerModalOpen, setQuickCustomerModalOpen] = useState(false);
  const [quickAppointmentModalOpen, setQuickAppointmentModalOpen] = useState(false);
  const [quickNoteModalOpen, setQuickNoteModalOpen] = useState(false);

  const { lang, locale, t } = useI18n();
  const [isLocked, setIsLocked] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(scopedStorageKey(ONBOARDING_DONE_KEY)) !== '1';
    } catch {
      return false;
    }
  });
  const completeOnboarding = useCallback(() => {
    try {
      localStorage.setItem(scopedStorageKey(ONBOARDING_DONE_KEY), '1');
    } catch {
      // ignore storage errors
    }
    setOnboardingOpen(false);
  }, []);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [pushStatus, setPushStatus] = useState<PushStatusInfo>({
    supported: false,
    permission: 'unsupported',
    subscribed: false,
    needsIosInstall: false,
    endpoint: null,
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [syncedReminderCount, setSyncedReminderCount] = useState(0);

  const showToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info', undoAction?: () => Promise<void>) => {
      const id = generateId('toast');
      setToast({ id, text, tone, undoAction });
      window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, undoAction ? 6500 : 3500);
    },
    []
  );

  const dismissToast = useCallback(() => setToast(null), []);

  const refreshWorkspace = useCallback(
    async (targetId?: string) => {
      let idToLoad = targetId || activeAgencyId;
      if(staff){
        const db=await getDb(),available=await db.getAll('agencies');
        if(available.length&&!available.some(a=>a.id===idToLoad)){idToLoad=available[0].id;setActiveAgencyId(idToLoad);localStorage.setItem(scopedStorageKey(ACTIVE_AGENCY_KEY),idToLoad);}
      }
      const ws = await loadAgencyWorkspace(idToLoad,!viewer);
      setAgency(ws.agency);
      setAgencies(ws.agencies);
      setAllProperties(ws.properties);
      setOwners(ws.owners.filter((o) => !o.deletedAt));
      setAllCustomers(ws.customers);
      setAppointments(ws.appointments.filter((a) => !a.deletedAt));
      setQuickNotes(ws.quickNotes.filter((n) => !n.deletedAt));
      setSavedFilters(ws.savedFilters);
      setDrafts(ws.drafts);
      setSyncQueue(ws.syncQueue);
      return ws;
    },
    [activeAgencyId,staff,viewer]
  );

  useEffect(() => {
    refreshWorkspace().then((ws) => {
      if (!staff && ws.agency.pinLockEnabled && ws.agency.pinCodeHash) {
        setIsLocked(true);
      }
      setReady(true);
    });
  }, [refreshWorkspace]);

  // Apply light/dark theme class to <html> and brand custom properties
  useEffect(() => {
    const root = document.documentElement;
    if (agency.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.setProperty('--brand-primary', agency.primaryColor || '#122B40');
    root.style.setProperty('--brand-secondary', agency.secondaryColor || '#167D70');
  }, [agency.theme, agency.primaryColor, agency.secondaryColor]);

  // Online/Offline listener
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Check Web Push subscription status on boot
  useEffect(() => {
    if(!staff)getPushStatus().then(setPushStatus);
  }, []);

  // Automatically sync upcoming appointments to the background push server
  useEffect(() => {
    if (staff || !ready || !isOnline || !pushStatus.subscribed) return;
    syncAppointmentRemindersToServer(appointments, lang).then((count) => {
      setSyncedReminderCount(count);
    });
  }, [ready, isOnline, pushStatus.subscribed, appointments, lang]);

  // Fallback local reminder checker when offline or not subscribed to server push
  useEffect(() => {
    if (staff || !ready || typeof Notification === 'undefined' || Notification.permission !== 'granted') {
      return;
    }
    const timer = window.setInterval(async () => {
      // Avoid duplicate alerts when online & subscribed to server push
      if (isOnline && pushStatus.subscribed) return;
      const nowMs = Date.now();
      const db = await getDb();
      for (const appt of appointments) {
        const latest = await db.get('appointments', appt.id);
        if (!latest || latest.completed || latest.notified || latest.deletedAt) continue;
        const apptMs = new Date(appt.dateTime).getTime();
        const leadMs = (appt.reminderMinutesBefore ?? 30) * 60_000;
        if (apptMs - leadMs <= nowMs && apptMs + 300_000 >= nowMs) {
          const timeStr = new Date(appt.dateTime).toLocaleTimeString(locale, {
            hour: '2-digit',
            minute: '2-digit',
          });
          await showServiceWorkerNotification(
            `${t('calendar.reminder')}: ${appt.title}`,
            `${timeStr}${appt.locationNote ? ` — ${appt.locationNote}` : ''}`,
            `mulkpro-appt-${appt.id}`
          );
          await db.put('appointments', { ...latest, notified: true });
        }
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [ready, isOnline, pushStatus.subscribed, appointments, locale, t]);

  const enablePushAlerts = useCallback(async () => {
    if(staff)return;
    setPushBusy(true);
    try {
      const next = await enableBackgroundPush(appointments, lang);
      setPushStatus(next);
      if (next.subscribed) {
        const count = await syncAppointmentRemindersToServer(appointments, lang);
        setSyncedReminderCount(count);
        showToast(t('push.enabledToast'), 'success');
      } else if (next.permission === 'denied') {
        showToast(t('push.deniedDesc'), 'warning');
      } else {
        showToast(t('push.errorToast'), 'warning');
      }
    } catch {
      showToast(t('push.errorToast'), 'error');
    } finally {
      setPushBusy(false);
    }
  }, [appointments, lang, showToast, t]);

  const disablePushAlerts = useCallback(async () => {
    if(staff)return;
    setPushBusy(true);
    try {
      const next = await disableBackgroundPush();
      setPushStatus(next);
      setSyncedReminderCount(0);
      showToast(t('push.disabledToast'), 'info');
    } finally {
      setPushBusy(false);
    }
  }, [showToast, t]);

  const sendTestPushAlert = useCallback(async () => {
    if(staff)return;
    setPushBusy(true);
    try {
      const ok = await sendTestBackgroundPush(lang);
      if (ok) {
        showToast(t('push.testSentToast'), 'success');
      } else {
        showToast(t('push.errorToast'), 'error');
      }
    } catch {
      showToast(t('push.errorToast'), 'error');
    } finally {
      setPushBusy(false);
    }
  }, [lang, showToast, t]);

  const unlockWithPin = useCallback(
    async (pin: string) => {
      if (!agency.pinCodeHash) {
        setIsLocked(false);
        return true;
      }
      const hashed = await hashPin(pin);
      if (hashed === agency.pinCodeHash) {
        setIsLocked(false);
        return true;
      }
      return false;
    },
    [agency.pinCodeHash]
  );

  const lockApp = useCallback(() => {
    if (!staff && agency.pinLockEnabled && agency.pinCodeHash) {
      setIsLocked(true);
    }
  }, [agency.pinLockEnabled, agency.pinCodeHash]);

  const updateAgency = useCallback(
    async (patch: Partial<AgencyProfile>) => {
      if(staff)return;
      const db = await getDb();
      const updated: AgencyProfile = {
        ...agency,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      await db.put('agencies', updated);
      setAgency(updated);
      setAgencies((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    },
    [agency]
  );

  const switchAgency = useCallback(async (newAgencyId: string) => {
    localStorage.setItem(scopedStorageKey(ACTIVE_AGENCY_KEY), newAgencyId);
    setActiveAgencyId(newAgencyId);
    setSelectedPropertyId(null);
    setSelectedCustomerId(null);
    await refreshWorkspace(newAgencyId);
  }, [refreshWorkspace]);

  const createNewAgency = useCallback(
    async (name: string, advisorName: string) => {
      if(staff)return;
      const db = await getDb();
      const newId = generateId('agency');
      const created = {
        ...createDefaultAgency(newId),
        agencyName: name.trim(),
        advisorName: advisorName.trim() || 'Danışman',
      };
      await db.put('agencies', created);
      await switchAgency(newId);
      showToast(`"${created.agencyName}" ofis alanı oluşturuldu ve izole edildi.`, 'success');
    },
    [switchAgency, showToast]
  );

  const saveProperty = useCallback(
    async (prop: PropertyRecord) => {
      if(viewer)return;
      const db = await getDb();
      const stamped: PropertyRecord = {
        ...prop,
        agencyId: activeAgencyId,
        updatedAt: new Date().toISOString(),
      };
      await db.put('properties', stamped);
      await enqueueSync(activeAgencyId, 'properties', stamped.id, 'upsert');
      await refreshWorkspace();
    },
    [activeAgencyId, refreshWorkspace]
  );

  const softDeleteProperty = useCallback(
    async (id: string) => {
      if(viewer)return;
      const db = await getDb();
      const target = await db.get('properties', id);
      if (!target || target.agencyId !== activeAgencyId) return;
      await db.put('properties', { ...target, deletedAt: new Date().toISOString() });
      await enqueueSync(activeAgencyId, 'properties', id, 'delete');
      if (selectedPropertyId === id) setSelectedPropertyId(null);
      await refreshWorkspace();
      showToast('Portföy çöp kutusuna taşındı.', 'info', async () => {
        const current = await db.get('properties', id);
        if (current) {
          await db.put('properties', { ...current, deletedAt: undefined });
          await refreshWorkspace();
        }
      });
    },
    [activeAgencyId, selectedPropertyId, refreshWorkspace, showToast]
  );

  const restoreProperty = useCallback(
    async (id: string) => {
      if(viewer)return;
      const db = await getDb();
      const target = await db.get('properties', id);
      if (!target || target.agencyId !== activeAgencyId) return;
      await db.put('properties', { ...target, deletedAt: undefined, updatedAt: new Date().toISOString() });
      await refreshWorkspace();
      showToast('Portföy geri yüklendi.', 'success');
    },
    [activeAgencyId, refreshWorkspace, showToast]
  );

  const permanentlyDeleteProperty = useCallback(
    async (id: string) => {
      if(staff)return;
      const db = await getDb();
      const target = await db.get('properties', id);
      if (!target || target.agencyId !== activeAgencyId || !target.deletedAt) return;
      const mediaList = await db.getAllFromIndex('mediaBlobs', 'by-property', id);
      for (const m of mediaList) if (m.agencyId === activeAgencyId) await db.delete('mediaBlobs', m.id);
      await db.delete('properties', id);
      await refreshWorkspace();
      showToast('Portföy ve medyaları kalıcı olarak silindi.', 'info');
    },
    [activeAgencyId, refreshWorkspace, showToast]
  );

  const toggleFavoriteProperty = useCallback(
    async (id: string) => {
      if(viewer)return;
      const db = await getDb();
      const target = await db.get('properties', id);
      if (!target || target.agencyId !== activeAgencyId) return;
      await db.put('properties', { ...target, isFavorite: !target.isFavorite });
      await refreshWorkspace();
    },
    [activeAgencyId, refreshWorkspace]
  );

  const saveOwner = useCallback(
    async (owner: OwnerRecord) => {
      if(viewer)return;
      const db = await getDb();
      await db.put('owners', { ...owner, agencyId: activeAgencyId, updatedAt: new Date().toISOString() });
      await refreshWorkspace();
    },
    [activeAgencyId, refreshWorkspace]
  );

  const saveCustomer = useCallback(
    async (cust: CustomerRecord) => {
      if(viewer)return;
      const db = await getDb();
      const stamped: CustomerRecord = {
        ...cust,
        agencyId: activeAgencyId,
        updatedAt: new Date().toISOString(),
      };
      await db.put('customers', stamped);
      await enqueueSync(activeAgencyId, 'customers', stamped.id, 'upsert');
      await refreshWorkspace();
    },
    [activeAgencyId, refreshWorkspace]
  );

  const softDeleteCustomer = useCallback(
    async (id: string) => {
      if(viewer)return;
      const db = await getDb();
      const target = await db.get('customers', id);
      if (!target || target.agencyId !== activeAgencyId) return;
      await db.put('customers', { ...target, deletedAt: new Date().toISOString() });
      if (selectedCustomerId === id) setSelectedCustomerId(null);
      await refreshWorkspace();
      showToast('Müşteri çöp kutusuna taşındı.', 'info', async () => {
        const curr = await db.get('customers', id);
        if (curr) {
          await db.put('customers', { ...curr, deletedAt: undefined });
          await refreshWorkspace();
        }
      });
    },
    [activeAgencyId, selectedCustomerId, refreshWorkspace, showToast]
  );

  const restoreCustomer = useCallback(
    async (id: string) => {
      if(viewer)return;
      const db = await getDb();
      const target = await db.get('customers', id);
      if (!target || target.agencyId !== activeAgencyId) return;
      await db.put('customers', { ...target, deletedAt: undefined, updatedAt: new Date().toISOString() });
      await refreshWorkspace();
      showToast('Müşteri kaydı geri yüklendi.', 'success');
    },
    [activeAgencyId, refreshWorkspace, showToast]
  );

  const permanentlyDeleteCustomer = useCallback(
    async (id: string) => {
      if(staff)return;
      const db = await getDb();
      const target = await db.get('customers', id);
      if (!target || target.agencyId !== activeAgencyId || !target.deletedAt) return;
      await db.delete('customers', id);
      await refreshWorkspace();
      showToast('Müşteri kaydı kalıcı olarak silindi.', 'info');
    },
    [activeAgencyId, refreshWorkspace, showToast]
  );

  const saveAppointment = useCallback(
    async (appt: AppointmentRecord) => {
      if(viewer)return;
      const db = await getDb();
      await db.put('appointments', {
        ...appt,
        agencyId: activeAgencyId,
        updatedAt: new Date().toISOString(),
      });
      await enqueueSync(activeAgencyId, 'appointments', appt.id, 'upsert');
      await refreshWorkspace();
    },
    [activeAgencyId, refreshWorkspace]
  );

  const deleteAppointment = useCallback(
    async (id: string) => {
      if(viewer)return;
      const db = await getDb();
      const target = await db.get('appointments', id);
      if (!target || target.agencyId !== activeAgencyId) return;
      await db.put('appointments', { ...target, deletedAt: new Date().toISOString() });
      await refreshWorkspace();
      showToast('Randevu silindi.', 'info', async () => {
        const curr = await db.get('appointments', id);
        if (curr) {
          await db.put('appointments', { ...curr, deletedAt: undefined });
          await refreshWorkspace();
        }
      });
    },
    [activeAgencyId, refreshWorkspace, showToast]
  );

  const addQuickNote = useCallback(
    async (content: string, propertyId?: string, customerId?: string) => {
      if(viewer)return;
      const db = await getDb();
      const note: QuickNoteRecord = {
        id: generateId('note'),
        agencyId: activeAgencyId,
        content: content.trim(),
        propertyId,
        customerId,
        createdAt: new Date().toISOString(),
      };
      await db.put('quickNotes', note);
      await refreshWorkspace();
      showToast('Hızlı not kaydedildi.', 'success');
    },
    [activeAgencyId, refreshWorkspace, showToast]
  );

  const deleteQuickNote = useCallback(
    async (id: string) => {
      if(viewer)return;
      const db = await getDb();
      await db.delete('quickNotes', id);
      await refreshWorkspace();
    },
    [refreshWorkspace]
  );

  const saveFilter = useCallback(
    async (filter: SavedFilterRecord) => {
      if(viewer)return;
      const db = await getDb();
      await db.put('savedFilters', { ...filter, agencyId: activeAgencyId });
      await refreshWorkspace();
      showToast(`"${filter.name}" filtresi kaydedildi.`, 'success');
    },
    [activeAgencyId, refreshWorkspace, showToast]
  );

  const deleteSavedFilter = useCallback(
    async (id: string) => {
      if(viewer)return;
      const db = await getDb();
      await db.delete('savedFilters', id);
      await refreshWorkspace();
    },
    [refreshWorkspace]
  );

  const saveDraft = useCallback(
    async (draft: PropertyDraftRecord) => {
      if(viewer)return;
      const db = await getDb();
      await db.put('drafts', {
        ...draft,
        agencyId: activeAgencyId,
        updatedAt: new Date().toISOString(),
      });
      await refreshWorkspace();
    },
    [activeAgencyId, refreshWorkspace]
  );

  const deleteDraft = useCallback(
    async (id: string) => {
      if(viewer)return;
      const db = await getDb();
      await db.delete('drafts', id);
      await refreshWorkspace();
    },
    [refreshWorkspace]
  );

  const loadDemoWorkspace = useCallback(async () => {
    if(staff)return;
    await seedOptInDemoData(activeAgencyId);
    await refreshWorkspace();
    showToast('Örnek çalışma kayıtları eklendi (tek tıkla kaldırılabilir).', 'success');
  }, [activeAgencyId, refreshWorkspace, showToast]);

  const removeDemoWorkspace = useCallback(async () => {
    if(staff)return;
    await clearDemoData(activeAgencyId);
    await refreshWorkspace();
    showToast('Tüm örnek kayıtlar temizlendi. Gerçek kayıtlarınız korundu.', 'info');
  }, [activeAgencyId, refreshWorkspace, showToast]);

  const properties = allProperties.filter((p) => !p.deletedAt);
  const trashedProperties = allProperties.filter((p) => Boolean(p.deletedAt));
  const customers = allCustomers.filter((c) => !c.deletedAt);
  const trashedCustomers = allCustomers.filter((c) => Boolean(c.deletedAt));
  const hasDemoData =
    properties.some((p) => p.isDemo) || customers.some((c) => c.isDemo);

  return (
    <CRMContext.Provider
      value={{
        ready,
        isOnline,
        agency,
        agencies,
        properties,
        trashedProperties,
        owners,
        customers,
        trashedCustomers,
        appointments,
        quickNotes,
        savedFilters,
        drafts,
        syncQueue,
        hasDemoData,
        activeTab,
        setActiveTab,
        menuSubView,
        setMenuSubView,
        selectedPropertyId,
        setSelectedPropertyId,
        selectedCustomerId,
        setSelectedCustomerId,
        portfolioFilterPreset,
        setPortfolioFilterPreset,
        openPortfoliosWithFilter: (preset) => {
          setSelectedPropertyId(null);
          setPortfolioFilterPreset(preset);
          setActiveTab('portfolios');
        },
        addSheetOpen,
        setAddSheetOpen,
        wizardState,
        openPropertyWizard: (opts) => setWizardState({ open: true, ...opts }),
        closePropertyWizard: () => setWizardState((s) => ({ ...s, open: false })),
        quickCustomerModalOpen,
        setQuickCustomerModalOpen,
        quickAppointmentModalOpen,
        setQuickAppointmentModalOpen,
        quickNoteModalOpen,
        setQuickNoteModalOpen,
        isLocked,
        unlockWithPin,
        lockApp,
        onboardingOpen,
        setOnboardingOpen,
        completeOnboarding,
        pushStatus,
        pushBusy,
        syncedReminderCount,
        enablePushAlerts,
        disablePushAlerts,
        sendTestPushAlert,
        refreshWorkspace: async () => {
          await refreshWorkspace();
        },
        updateAgency,
        switchAgency,
        createNewAgency,
        saveProperty,
        softDeleteProperty,
        restoreProperty,
        permanentlyDeleteProperty,
        toggleFavoriteProperty,
        saveOwner,
        saveCustomer,
        softDeleteCustomer,
        restoreCustomer,
        permanentlyDeleteCustomer,
        saveAppointment,
        deleteAppointment,
        addQuickNote,
        deleteQuickNote,
        saveFilter,
        deleteSavedFilter,
        saveDraft,
        deleteDraft,
        loadDemoWorkspace,
        removeDemoWorkspace,
        toast,
        showToast,
        dismissToast,
      }}
    >
      {children}
    </CRMContext.Provider>
  );
};

export function useCRM(): CRMContextValue {
  const ctx = useContext(CRMContext);
  if (!ctx) throw new Error('useCRM must be used within CRMProvider');
  return ctx;
}
