import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Building2,
  Calendar as CalendarIcon,
  CheckCircle2,
  Circle,
  Edit3,
  Plus,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useI18n } from '../../context/I18nContext';
import { APPOINTMENT_TYPE_LABELS, generateId, toLocalDateKey } from '../../constants/catalog';
import { AppointmentRecord, AppointmentType } from '../../types/crm';
import { PWAInstallButton } from '../common/PWAInstallButton';

function toLocalTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '14:00';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const AppointmentFormModal: React.FC<{
  open: boolean;
  onClose: () => void;
  editing?: AppointmentRecord | null;
}> = ({ open, onClose, editing }) => {
  const { agency, properties, customers, saveAppointment, showToast } = useCRM();
  const { t, appointmentTypeLabel } = useI18n();
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [type, setType] = useState<AppointmentType>('daire_gosterimi');
  const [date, setDate] = useState(() => toLocalDateKey(new Date()));
  const [time, setTime] = useState('14:00');
  const [propertyId, setPropertyId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [locationNote, setLocationNote] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState(30);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setTitle(editing.title || '');
      setType(editing.type);
      setDate(toLocalDateKey(editing.dateTime));
      setTime(toLocalTimeInput(editing.dateTime));
      setPropertyId(editing.propertyId || '');
      setCustomerId(editing.customerId || '');
      setLocationNote(editing.locationNote || '');
      setReminderMinutes(editing.reminderMinutesBefore ?? 30);
    } else {
      setTitle('');
      setType('daire_gosterimi');
      setDate(toLocalDateKey(new Date()));
      setTime('14:00');
      setPropertyId('');
      setCustomerId('');
      setLocationNote('');
      setReminderMinutes(30);
    }
  }, [open, editing]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const dateTime = new Date(`${date}T${time}:00`);
    if (!date || !time || !Number.isFinite(dateTime.getTime())) {showToast('Geçerli bir tarih ve saat seçin.', 'warning');return;}
    const resolvedTitle = title.trim() || appointmentTypeLabel(type);
    const now = new Date().toISOString();
    const record: AppointmentRecord = {
      id: editing?.id || generateId('appt'),
      agencyId: editing?.agencyId || agency.id,
      advisorId: editing?.advisorId || 'advisor_1',
      title: resolvedTitle,
      type,
      dateTime: dateTime.toISOString(),
      durationMinutes: editing?.durationMinutes ?? 45,
      propertyId: propertyId || undefined,
      customerId: customerId || undefined,
      locationNote: locationNote.trim() || undefined,
      completed: editing?.completed ?? false,
      notified: editing ? false : undefined,
      reminderMinutesBefore: reminderMinutes,
      createdAt: editing?.createdAt || now,
      updatedAt: now,
    };
    setSaving(true);
    try {await saveAppointment(record); showToast(editing ? t('calendar.editModalTitle') : t('calendar.addAppt'), 'success'); onClose();}
    catch {showToast('Randevu kaydedilemedi. Yeniden deneyin.', 'error');}
    finally {setSaving(false);}
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full sm:max-w-md bg-white dark:bg-[#131E2C] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 pb-safe space-y-4 animate-sheet-up"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#182230] dark:text-white">
            {editing ? t('calendar.editModalTitle') : t('calendar.newModalTitle')}
          </h2>
          <button type="button" onClick={onClose} className="p-2 text-[#718096]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#718096] mb-1">
              {t('calendar.type')}
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as AppointmentType)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            >
              {(Object.keys(APPOINTMENT_TYPE_LABELS) as AppointmentType[]).map((k) => (
                <option key={k} value={k}>
                  {appointmentTypeLabel(k)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#718096] mb-1">
              {t('calendar.fieldTitle')}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={appointmentTypeLabel(type)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">
                {t('calendar.date')}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">
                {t('calendar.time')}
              </label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">
                {t('calendar.property')}
              </label>
              <select
                value={propertyId}
                onChange={(e) => setPropertyId(e.target.value)}
                className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                <option value="">{t('calendar.notSelected')}</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.portfolioNo} · {p.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">
                {t('calendar.customer')}
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                <option value="">{t('calendar.notSelected')}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">
                {t('calendar.locationNote')}
              </label>
              <input
                type="text"
                value={locationNote}
                onChange={(e) => setLocationNote(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#718096] mb-1">
                {t('calendar.reminder')}
              </label>
              <select
                value={reminderMinutes}
                onChange={(e) => setReminderMinutes(Number(e.target.value))}
                className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                <option value={15}>{t('calendar.rem15')}</option>
                <option value={30}>{t('calendar.rem30')}</option>
                <option value={60}>{t('calendar.rem60')}</option>
                <option value={1440}>{t('calendar.rem1440')}</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className="flex-1 min-h-[46px] rounded-xl bg-[#167D70] text-white text-sm font-semibold"
          >
            {t('common.save')}
          </button>
        </div>
      </form>
    </div>
  );
};

export const CalendarView: React.FC = () => {
  const {
    appointments,
    properties,
    customers,
    saveAppointment,
    deleteAppointment,
    setQuickAppointmentModalOpen,
    setSelectedPropertyId,
    setSelectedCustomerId,
    setActiveTab,
    pushStatus,
    pushBusy,
    syncedReminderCount,
    enablePushAlerts,
    disablePushAlerts,
    sendTestPushAlert,
  } = useCRM();
  const { t, locale, appointmentTypeLabel } = useI18n();

  const [view, setView] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [selectedDate, setSelectedDate] = useState(() => toLocalDateKey(new Date()));
  const [editingAppt, setEditingAppt] = useState<AppointmentRecord | null>(null);

  const visibleAppointments = useMemo(() => {
    const base = new Date(`${selectedDate}T00:00:00`);
    return appointments.filter((a) => {
      const d = new Date(a.dateTime);
      if (view === 'daily') {
        return toLocalDateKey(a.dateTime) === selectedDate;
      }
      if (view === 'weekly') {
        const diff = (d.getTime() - base.getTime()) / 86400000;
        return diff >= -1 && diff <= 7;
      }
      return d.getMonth() === base.getMonth() && d.getFullYear() === base.getFullYear();
    });
  }, [appointments, view, selectedDate]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#182230] dark:text-white tracking-tight">
            {t('calendar.title')}
          </h1>
          <p className="text-xs text-[#718096] mt-0.5">{t('calendar.subtitle')}</p>
        </div>

        <button
          onClick={() => setQuickAppointmentModalOpen(true)}
          className="min-h-[42px] px-4 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>{t('calendar.addAppt')}</span>
        </button>
      </div>

      {/* Closed-App Background Web Push Notification Control Card */}
      <div
        className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          pushStatus.subscribed
            ? 'bg-teal-50/70 dark:bg-teal-950/25 border-teal-200 dark:border-teal-900/70'
            : 'bg-white dark:bg-[#131E2C] border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              pushStatus.subscribed
                ? 'bg-[#167D70] text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-[#122B40] dark:text-teal-300'
            }`}
          >
            {pushStatus.subscribed ? (
              <BellRing className="w-5 h-5" />
            ) : (
              <Bell className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#182230] dark:text-white">
              {t('push.cardTitle')}
            </p>
            <p className="text-xs text-[#718096] dark:text-slate-300 mt-0.5">
              {pushStatus.needsIosInstall
                ? t('push.iosInstallDesc')
                : !pushStatus.supported
                  ? t('push.unsupportedDesc')
                  : pushStatus.permission === 'denied'
                    ? t('push.deniedDesc')
                    : pushStatus.subscribed
                      ? `${t('push.activeDesc')} (${t('push.syncedCount', {
                          count: syncedReminderCount,
                        })})`
                      : t('push.inactiveDesc')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pushStatus.needsIosInstall ? (
            <PWAInstallButton />
          ) : pushStatus.supported && pushStatus.permission !== 'denied' ? (
            pushStatus.subscribed ? (
              <>
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={sendTestPushAlert}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#122B40] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t('push.testBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={disablePushAlerts}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#718096] hover:text-[#DC2626] flex items-center gap-1 disabled:opacity-50"
                >
                  <BellOff className="w-3.5 h-3.5" />
                  <span>{t('push.disableBtn')}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={pushBusy}
                onClick={enablePushAlerts}
                className="min-h-[40px] px-4 rounded-xl bg-[#167D70] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <BellRing className="w-4 h-4" />
                <span>{t('push.enableBtn')}</span>
              </button>
            )
          ) : null}
        </div>
      </div>

      {/* View Switcher & Date Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center p-1 rounded-xl bg-white dark:bg-[#131E2C] border border-slate-200 dark:border-slate-800">
          {(
            [
              ['daily', t('calendar.daily')],
              ['weekly', t('calendar.weekly')],
              ['monthly', t('calendar.monthly')],
            ] as const
          ).map(([v, lbl]) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                view === v ? 'bg-[#122B40] text-white dark:bg-[#167D70]' : 'text-[#718096]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <input
          type="date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131E2C] text-xs font-mono-num"
        />
      </div>

      {visibleAppointments.length === 0 ? (
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center">
          <CalendarIcon className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-bold text-[#182230] dark:text-white">
            {t('calendar.empty')}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#131E2C] rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {visibleAppointments.map((a) => {
            const linkedProp = a.propertyId
              ? properties.find((p) => p.id === a.propertyId)
              : undefined;
            const linkedCust = a.customerId
              ? customers.find((c) => c.id === a.customerId)
              : undefined;
            return (
              <div key={a.id} className="p-4 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    onClick={() => saveAppointment({ ...a, completed: !a.completed })}
                    className="mt-0.5 text-[#167D70] shrink-0"
                    aria-label={t('common.ok')}
                  >
                    {a.completed ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-300 dark:text-slate-600" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-bold ${
                        a.completed
                          ? 'line-through text-slate-400'
                          : 'text-[#182230] dark:text-white'
                      }`}
                    >
                      {a.title}
                    </p>
                    <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">
                      {appointmentTypeLabel(a.type)}
                      {a.locationNote ? ` · ${a.locationNote}` : ''}
                    </p>
                    <p className="text-xs font-mono-num text-[#122B40] dark:text-teal-400 mt-1">
                      {new Date(a.dateTime).toLocaleString(locale, {
                        weekday: 'short',
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                    {(linkedProp || linkedCust) && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {linkedProp && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPropertyId(linkedProp.id);
                              setActiveTab('portfolios');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-[#122B40] dark:text-teal-300 hover:bg-slate-200/80 dark:hover:bg-slate-700 max-w-full"
                          >
                            <Building2 className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {linkedProp.portfolioNo} · {linkedProp.title}
                            </span>
                          </button>
                        )}
                        {linkedCust && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCustomerId(linkedCust.id);
                              setActiveTab('customers');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/40 text-[11px] font-semibold text-[#167D70] dark:text-teal-300 hover:bg-teal-100/80 dark:hover:bg-teal-950/70 max-w-full"
                          >
                            <Users className="w-3 h-3 shrink-0" />
                            <span className="truncate">{linkedCust.fullName}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => setEditingAppt(a)}
                    className="p-2 text-slate-400 hover:text-[#122B40] dark:hover:text-white"
                    aria-label={t('common.edit')}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => deleteAppointment(a.id)}
                    className="p-2 text-slate-400 hover:text-[#DC2626]"
                    aria-label={t('common.delete')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AppointmentFormModal
        open={Boolean(editingAppt)}
        editing={editingAppt}
        onClose={() => setEditingAppt(null)}
      />
    </div>
  );
};
