import React, { useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  Calendar,
  CalendarPlus,
  Home,
  Lock,
  Menu as MenuIcon,
  Moon,
  Plus,
  Search,
  StickyNote,
  Sun,
  Undo2,
  UserPlus,
  Users,
  X,
  Zap,
  FilePlus2,
  MapPin,
  BarChart3,
  ChevronRight,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useI18n } from '../../context/I18nContext';
import { MediaImage } from '../common/MediaImage';
import { LanguageSwitcher } from '../common/LanguageSwitcher';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { formatCurrency, toLocalDateKey } from '../../constants/catalog';
import { MainTab } from '../../types/crm';

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const {
    agency,
    properties,
    customers,
    appointments,
    drafts,
    activeTab,
    setActiveTab,
    setMenuSubView,
    setSelectedPropertyId,
    setSelectedCustomerId,
    addSheetOpen,
    setAddSheetOpen,
    openPropertyWizard,
    setQuickCustomerModalOpen,
    setQuickAppointmentModalOpen,
    quickNoteModalOpen,
    setQuickNoteModalOpen,
    addQuickNote,
    updateAgency,
    isLocked,
    unlockWithPin,
    pushStatus,
    pushBusy,
    enablePushAlerts,
    toast,
    dismissToast,
  } = useCRM();
  const { t, locale, categoryLabel, customerTypeLabel } = useI18n();

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [notePropertyId, setNotePropertyId] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // Compute actionable notifications (mandate expiring within 14d, today's appointments, overdue calls)
  const notifications = useMemo(() => {
    const items: { id: string; title: string; detail: string; action: () => void }[] = [];
    const now = Date.now();
    const todayStr = toLocalDateKey(new Date());

    for (const a of appointments) {
      if (!a.completed && toLocalDateKey(a.dateTime) === todayStr) {
        items.push({
          id: `notif_a_${a.id}`,
          title: t('notif.todayAppt'),
          detail: `${new Date(a.dateTime).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })} · ${a.title}`,
          action: () => {
            setActiveTab('menu');
            setMenuSubView('calendar');
            setNotifOpen(false);
          },
        });
      }
    }

    for (const p of properties) {
      if (p.mandateEndDate && p.status === 'aktif') {
        const diffDays = Math.ceil((new Date(p.mandateEndDate).getTime() - now) / 86400000);
        if (diffDays <= 14 && diffDays >= -7) {
          items.push({
            id: `notif_m_${p.id}`,
            title:
              diffDays < 0
                ? t('notif.mandateExpired')
                : t('notif.mandateDaysLeft', { days: diffDays }),
            detail: `${p.portfolioNo} · ${p.title}`,
            action: () => {
              setSelectedPropertyId(p.id);
              setActiveTab('portfolios');
              setNotifOpen(false);
            },
          });
        }
      }
    }

    for (const c of customers) {
      if (c.nextCallDate && toLocalDateKey(c.nextCallDate) <= todayStr) {
        items.push({
          id: `notif_c_${c.id}`,
          title: t('notif.callWaiting'),
          detail: `${c.fullName} · ${c.phone}`,
          action: () => {
            setSelectedCustomerId(c.id);
            setActiveTab('customers');
            setNotifOpen(false);
          },
        });
      }
    }

    return items;
  }, [appointments, properties, customers, locale, t, setActiveTab, setMenuSubView, setSelectedPropertyId, setSelectedCustomerId]);

  // Global search results
  const globalSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    if (!q) return { props: [], custs: [] };
    const props = properties
      .filter((p) =>
        `${p.portfolioNo} ${p.title} ${p.location.city} ${p.location.district} ${p.location.neighborhood} ${p.ownerName || ''}`
          .toLocaleLowerCase('tr-TR')
          .includes(q)
      )
      .slice(0, 6);
    const custs = customers
      .filter((c) =>
        `${c.fullName} ${c.phone} ${c.desiredRegions.join(' ')} ${c.notes || ''}`
          .toLocaleLowerCase('tr-TR')
          .includes(q)
      )
      .slice(0, 6);
    return { props, custs };
  }, [searchQuery, properties, customers]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await unlockWithPin(pinInput);
    if (!ok) {
      setPinError(t('pin.wrong'));
      setPinInput('');
    } else {
      setPinError('');
      setPinInput('');
    }
  };

  if (isLocked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA] dark:bg-[#0B131E] p-6">
        <form
          onSubmit={handlePinSubmit}
          className="w-full max-w-sm bg-white dark:bg-[#131E2C] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 shadow-sm text-center"
        >
          <div className="w-14 h-14 rounded-2xl bg-[#122B40] text-white flex items-center justify-center mx-auto mb-5">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#182230] dark:text-white mb-1">
            {agency.agencyName}
          </h1>
          <p className="text-sm text-[#718096] dark:text-slate-400 mb-6">{t('pin.prompt')}</p>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
            placeholder="••••"
            autoFocus
            className="w-full text-center text-2xl tracking-[0.5em] font-mono-num py-3.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[#182230] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#167D70]"
          />
          {pinError && <p className="text-xs text-[#DC2626] mt-2.5">{pinError}</p>}
          <button
            type="submit"
            className="mt-5 w-full min-h-[48px] rounded-xl bg-[#122B40] hover:bg-[#193A56] text-white font-semibold text-sm transition-colors"
          >
            {t('pin.unlock')}
          </button>
        </form>
      </div>
    );
  }

  const navigateTab = (tab: MainTab) => {
    setActiveTab(tab);
    setSelectedPropertyId(null);
    setSelectedCustomerId(null);
    if (tab === 'menu') setMenuSubView('hub');
  };

  const handleSaveQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    await addQuickNote(noteText, notePropertyId || undefined);
    setNoteText('');
    setNotePropertyId('');
    setQuickNoteModalOpen(false);
  };

  const toggleTheme = () => {
    updateAgency({ theme: agency.theme === 'dark' ? 'light' : 'dark' });
  };

  return (
    <div className="min-h-screen flex bg-[#F5F7FA] dark:bg-[#0B131E] text-[#182230] dark:text-slate-100">
      {/* Desktop Sidebar (lg+) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:start-0 bg-white dark:bg-[#131E2C] border-e border-slate-200/80 dark:border-slate-800 z-30">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-100 dark:border-slate-800/80">
          {agency.logoMediaId ? (
            <div className="w-9 h-9 rounded-xl overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700">
              <MediaImage mediaId={agency.logoMediaId} alt={agency.agencyName} />
            </div>
          ) : (
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-display font-bold text-sm shrink-0"
              style={{ backgroundColor: agency.primaryColor || '#122B40' }}
            >
              {agency.agencyName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#182230] dark:text-white truncate">
              {agency.agencyName}
            </p>
            <p className="text-xs text-[#718096] dark:text-slate-400 truncate">
              {agency.advisorName}
            </p>
          </div>
        </div>

        <div className="p-4">
          <button
            onClick={() => setAddSheetOpen(true)}
            className="w-full min-h-[44px] rounded-xl text-white font-semibold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.98] shadow-sm"
            style={{ backgroundColor: agency.secondaryColor || '#167D70' }}
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            <span>{t('nav.quickAdd')}</span>
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {[
            { id: 'home' as MainTab, label: t('nav.home'), icon: Home },
            { id: 'portfolios' as MainTab, label: t('nav.portfolios'), icon: Building2 },
            { id: 'customers' as MainTab, label: t('nav.customers'), icon: Users },
            { id: 'menu' as MainTab, label: t('nav.menuTools'), icon: MenuIcon },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigateTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#122B40] text-white dark:bg-[#167D70]'
                    : 'text-[#718096] dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-[#182230] dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-1">
            <p className="px-3.5 pb-1 text-xs font-medium text-[#718096] dark:text-slate-500">
              {t('nav.shortcuts')}
            </p>
            <button
              onClick={() => {
                setActiveTab('menu');
                setMenuSubView('map');
              }}
              className="w-full min-h-[40px] px-3.5 rounded-xl flex items-center gap-3 text-sm text-[#718096] dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-[#182230] dark:hover:text-white transition-colors"
            >
              <MapPin className="w-4 h-4 shrink-0" />
              <span>{t('nav.smartMap')}</span>
            </button>
            <button
              onClick={() => {
                setActiveTab('menu');
                setMenuSubView('calendar');
              }}
              className="w-full min-h-[40px] px-3.5 rounded-xl flex items-center gap-3 text-sm text-[#718096] dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-[#182230] dark:hover:text-white transition-colors"
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>{t('nav.calendar')}</span>
            </button>
            <button
              onClick={() => {
                setActiveTab('menu');
                setMenuSubView('analytics');
              }}
              className="w-full min-h-[40px] px-3.5 rounded-xl flex items-center gap-3 text-sm text-[#718096] dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-[#182230] dark:hover:text-white transition-colors"
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>{t('nav.analytics')}</span>
            </button>
          </div>
        </nav>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
          <button
            onClick={toggleTheme}
            className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-[#718096] dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
          >
            {agency.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{agency.theme === 'dark' ? t('nav.lightTheme') : t('nav.darkTheme')}</span>
          </button>
          {drafts.length > 0 && (
            <button
              onClick={() => openPropertyWizard({ mode: drafts[0].mode, draftId: drafts[0].id })}
              className="text-xs font-medium text-[#F59E0B] hover:underline"
            >
              {t('nav.draftsCount', { count: drafts.length })}
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:ps-64">
        {/* Compact Sticky Top Bar */}
        <header className="sticky top-0 z-30 h-14 pt-safe bg-white/90 dark:bg-[#131E2C]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-3">
          {/* Left: Brand & Advisor */}
          <button
            onClick={() => {
              setActiveTab('menu');
              setMenuSubView('agency');
            }}
            className="flex items-center gap-2.5 min-w-0 text-start group"
          >
            <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 bg-[#122B40] text-white flex items-center justify-center text-xs font-bold lg:hidden">
              {agency.avatarMediaId ? (
                <MediaImage mediaId={agency.avatarMediaId} alt={agency.advisorName} />
              ) : (
                agency.advisorName.slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#182230] dark:text-white truncate leading-tight">
                {agency.agencyName}
              </p>
              <p className="text-xs text-[#718096] dark:text-slate-400 truncate leading-tight">
                {agency.advisorName}
              </p>
            </div>
          </button>

          {/* Right: Install PWA, Language Switcher, Search, Notification, Theme */}
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton compact />
            <LanguageSwitcher />
            <button
              onClick={() => setSearchOpen(true)}
              aria-label={t('common.search')}
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#182230] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Search className="w-5 h-5" />
            </button>
            <button
              onClick={() => setNotifOpen(true)}
              aria-label={t('notif.title')}
              className="relative min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#182230] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Bell className="w-5 h-5" />
              {notifications.length > 0 && (
                <span className="absolute top-2 end-2 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center">
                  {notifications.length > 9 ? '9+' : notifications.length}
                </span>
              )}
            </button>
            <button
              onClick={toggleTheme}
              aria-label={agency.theme === 'dark' ? t('nav.lightTheme') : t('nav.darkTheme')}
              className="lg:hidden min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#182230] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {agency.theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {/* Scrollable Viewport */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 lg:px-8 pt-5 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation — Strictly 5 Items */}
      <nav
        aria-label={t('nav.menu')}
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#131E2C]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-16 px-1">
          <button
            onClick={() => navigateTab('home')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'home'
                ? 'text-[#122B40] dark:text-teal-400 font-semibold'
                : 'text-[#718096] dark:text-slate-400'
            }`}
          >
            <Home className="w-5 h-5" strokeWidth={activeTab === 'home' ? 2.3 : 1.8} />
            <span className="text-[11px] leading-none truncate max-w-full px-0.5">{t('nav.home')}</span>
          </button>

          <button
            onClick={() => navigateTab('portfolios')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'portfolios'
                ? 'text-[#122B40] dark:text-teal-400 font-semibold'
                : 'text-[#718096] dark:text-slate-400'
            }`}
          >
            <Building2 className="w-5 h-5" strokeWidth={activeTab === 'portfolios' ? 2.3 : 1.8} />
            <span className="text-[11px] leading-none truncate max-w-full px-0.5">{t('nav.portfolios')}</span>
          </button>

          {/* Center Large + Ekle Button */}
          <div className="flex items-center justify-center">
            <button
              onClick={() => setAddSheetOpen(true)}
              aria-label={t('nav.quickAdd')}
              className="w-14 h-12 rounded-2xl text-white flex items-center justify-center shadow-md active:scale-95 transition-transform"
              style={{ backgroundColor: agency.secondaryColor || '#167D70' }}
            >
              <Plus className="w-6 h-6" strokeWidth={2.6} />
            </button>
          </div>

          <button
            onClick={() => navigateTab('customers')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'customers'
                ? 'text-[#122B40] dark:text-teal-400 font-semibold'
                : 'text-[#718096] dark:text-slate-400'
            }`}
          >
            <Users className="w-5 h-5" strokeWidth={activeTab === 'customers' ? 2.3 : 1.8} />
            <span className="text-[11px] leading-none truncate max-w-full px-0.5">{t('nav.customers')}</span>
          </button>

          <button
            onClick={() => navigateTab('menu')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'menu'
                ? 'text-[#122B40] dark:text-teal-400 font-semibold'
                : 'text-[#718096] dark:text-slate-400'
            }`}
          >
            <MenuIcon className="w-5 h-5" strokeWidth={activeTab === 'menu' ? 2.3 : 1.8} />
            <span className="text-[11px] leading-none truncate max-w-full px-0.5">{t('nav.menu')}</span>
          </button>
        </div>
      </nav>

      {/* Center "+ Ekle" Modern Bottom Sheet */}
      {addSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setAddSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-[#131E2C] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 pb-safe animate-sheet-up"
          >
            <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#182230] dark:text-white">{t('add.title')}</h2>
              <button
                onClick={() => setAddSheetOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#718096] hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {/* Property Quick vs Detailed */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => {
                    setAddSheetOpen(false);
                    openPropertyWizard({ mode: 'quick' });
                  }}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-[#167D70] bg-slate-50/70 dark:bg-slate-800/50 text-start transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#167D70]/15 text-[#167D70] dark:text-teal-300 flex items-center justify-center mb-3">
                    <Zap className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-bold text-[#182230] dark:text-white">
                    {t('add.quickProperty')}
                  </p>
                  <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
                    {t('add.quickPropertySub')}
                  </p>
                </button>

                <button
                  onClick={() => {
                    setAddSheetOpen(false);
                    openPropertyWizard({ mode: 'detailed' });
                  }}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-[#122B40] bg-slate-50/70 dark:bg-slate-800/50 text-start transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#122B40]/12 dark:bg-sky-900/40 text-[#122B40] dark:text-sky-300 flex items-center justify-center mb-3">
                    <FilePlus2 className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-bold text-[#182230] dark:text-white">
                    {t('add.detailedProperty')}
                  </p>
                  <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
                    {t('add.detailedPropertySub')}
                  </p>
                </button>
              </div>

              <button
                onClick={() => {
                  setAddSheetOpen(false);
                  setQuickCustomerModalOpen(true);
                }}
                className="w-full min-h-[60px] px-4 rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-3.5 text-start transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#122B40] dark:text-teal-300 flex items-center justify-center shrink-0">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-[#182230] dark:text-white">
                    {t('add.newCustomer')}
                  </p>
                  <p className="text-xs text-[#718096] dark:text-slate-400">
                    {t('add.newCustomerSub')}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                onClick={() => {
                  setAddSheetOpen(false);
                  setQuickAppointmentModalOpen(true);
                }}
                className="w-full min-h-[60px] px-4 rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-3.5 text-start transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#122B40] dark:text-teal-300 flex items-center justify-center shrink-0">
                  <CalendarPlus className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-[#182230] dark:text-white">
                    {t('add.newAppointment')}
                  </p>
                  <p className="text-xs text-[#718096] dark:text-slate-400">
                    {t('add.newAppointmentSub')}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                onClick={() => {
                  setAddSheetOpen(false);
                  setQuickNoteModalOpen(true);
                }}
                className="w-full min-h-[60px] px-4 rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-3.5 text-start transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#122B40] dark:text-teal-300 flex items-center justify-center shrink-0">
                  <StickyNote className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-[#182230] dark:text-white">
                    {t('add.quickNote')}
                  </p>
                  <p className="text-xs text-[#718096] dark:text-slate-400">
                    {t('add.quickNoteSub')}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Note Modal */}
      {quickNoteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setQuickNoteModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveQuickNote}
            className="w-full sm:max-w-md bg-white dark:bg-[#131E2C] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 pb-safe animate-sheet-up"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#182230] dark:text-white">
                {t('add.quickNote')}
              </h2>
              <button
                type="button"
                onClick={() => setQuickNoteModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#718096]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <textarea
              rows={4}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder={t('add.notePlaceholder')}
              autoFocus
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3.5 text-sm text-[#182230] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#167D70]"
            />
            {properties.length > 0 && (
              <div className="mt-3">
                <label className="block text-xs font-medium text-[#718096] dark:text-slate-400 mb-1">
                  {t('add.linkProperty')}
                </label>
                <select
                  value={notePropertyId}
                  onChange={(e) => setNotePropertyId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-[#182230] dark:text-white"
                >
                  <option value="">{t('add.generalNote')}</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.portfolioNo} · {p.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="mt-4 flex gap-2.5">
              <button
                type="button"
                onClick={() => setQuickNoteModalOpen(false)}
                className="flex-1 min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-[#718096] dark:text-slate-300"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={!noteText.trim()}
                className="flex-1 min-h-[46px] rounded-xl bg-[#122B40] disabled:opacity-40 text-white text-sm font-semibold"
              >
                {t('add.saveNote')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Global Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-xs p-4 pt-12 sm:pt-20"
          onClick={() => setSearchOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <Search className="w-5 h-5 text-[#718096]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('search.placeholder')}
                autoFocus
                className="flex-1 bg-transparent text-sm text-[#182230] dark:text-white placeholder:text-slate-400 focus:outline-none"
              />
              <button
                onClick={() => setSearchOpen(false)}
                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#718096] hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[65vh] overflow-y-auto p-3 space-y-4">
              {!searchQuery.trim() ? (
                <p className="text-xs text-[#718096] dark:text-slate-400 text-center py-6">
                  {t('search.hint')}
                </p>
              ) : globalSearchResults.props.length === 0 && globalSearchResults.custs.length === 0 ? (
                <p className="text-sm text-[#718096] dark:text-slate-400 text-center py-6">
                  {t('search.empty', { query: searchQuery })}
                </p>
              ) : (
                <>
                  {globalSearchResults.props.length > 0 && (
                    <div>
                      <p className="px-2 pb-1.5 text-xs font-semibold text-[#718096]">
                        {t('nav.portfolios')}
                      </p>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {globalSearchResults.props.map((p) => (
                          <button
                            key={p.id}
                            onClick={() => {
                              setSelectedPropertyId(p.id);
                              setActiveTab('portfolios');
                              setSearchOpen(false);
                            }}
                            className="w-full py-2.5 px-2 flex items-center justify-between gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-lg"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#182230] dark:text-white truncate">
                                {p.title}
                              </p>
                              <p className="text-xs text-[#718096] dark:text-slate-400 truncate">
                                {p.portfolioNo} · {p.location.district} {p.location.neighborhood} ·{' '}
                                {categoryLabel(p.category)}
                              </p>
                            </div>
                            <span className="text-xs font-semibold font-mono-num text-[#167D70] shrink-0">
                              {formatCurrency(p.pricing.listingPrice, p.pricing.currency)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {globalSearchResults.custs.length > 0 && (
                    <div>
                      <p className="px-2 pb-1.5 text-xs font-semibold text-[#718096]">
                        {t('nav.customers')}
                      </p>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {globalSearchResults.custs.map((c) => (
                          <button
                            key={c.id}
                            onClick={() => {
                              setSelectedCustomerId(c.id);
                              setActiveTab('customers');
                              setSearchOpen(false);
                            }}
                            className="w-full py-2.5 px-2 flex items-center justify-between gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-lg"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#182230] dark:text-white truncate">
                                {c.fullName}
                              </p>
                              <p className="text-xs text-[#718096] dark:text-slate-400 truncate">
                                {customerTypeLabel(c.customerType)} · {c.phone}
                              </p>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Notification Center Drawer */}
      {notifOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
          onClick={() => setNotifOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#131E2C] h-full border-s border-slate-200 dark:border-slate-800 flex flex-col"
          >
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-[#182230] dark:text-white">
                {t('notif.title')}
              </h2>
              <button
                onClick={() => setNotifOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#718096]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Closed-App Background Push Quick Enable */}
            {pushStatus.supported && !pushStatus.subscribed && !pushStatus.needsIosInstall && (
              <div className="mx-4 mt-4 p-3.5 rounded-2xl bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900 space-y-2">
                <p className="text-xs font-bold text-[#122B40] dark:text-teal-200">
                  {t('push.cardTitle')}
                </p>
                <p className="text-[11px] text-[#718096] dark:text-slate-300">
                  {pushStatus.permission === 'denied' ? t('push.deniedDesc') : t('push.inactiveDesc')}
                </p>
                {pushStatus.permission !== 'denied' && (
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={enablePushAlerts}
                    className="w-full min-h-[38px] rounded-xl bg-[#167D70] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {t('push.enableBtn')}
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {notifications.length === 0 ? (
                <div className="text-center py-12">
                  <Bell className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-medium text-[#182230] dark:text-white">
                    {t('notif.emptyTitle')}
                  </p>
                  <p className="text-xs text-[#718096] dark:text-slate-400 mt-1">
                    {t('notif.emptySub')}
                  </p>
                </div>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    onClick={n.action}
                    className="w-full p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-start transition-colors"
                  >
                    <p className="text-xs font-semibold text-[#167D70] dark:text-teal-400">
                      {n.title}
                    </p>
                    <p className="text-sm text-[#182230] dark:text-white mt-0.5">{n.detail}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Undo-Capable Action Toast */}
      {toast && (
        <div className="fixed bottom-20 lg:bottom-6 start-4 end-4 sm:start-auto sm:end-6 sm:max-w-md z-50">
          <div className="bg-[#122B40] dark:bg-slate-800 text-white rounded-2xl px-4 py-3 shadow-lg flex items-center justify-between gap-3">
            <p className="text-sm leading-snug">{toast.text}</p>
            <div className="flex items-center gap-2 shrink-0">
              {toast.undoAction && (
                <button
                  onClick={async () => {
                    await toast.undoAction?.();
                    dismissToast();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold flex items-center gap-1"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  {t('common.undo')}
                </button>
              )}
              <button
                onClick={dismissToast}
                aria-label={t('common.close')}
                className="p-1 text-white/70 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
