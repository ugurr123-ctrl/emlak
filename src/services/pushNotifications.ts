import {isNativeIOS} from './nativePlatform';
import {nativeReminderStatus,enableNativeReminders,disableNativeReminders,nativeSyncReminders,testNativeReminder} from './nativeReminders';
import { registerSW } from 'virtual:pwa-register';
import { APPOINTMENT_TYPE_I18N, LanguageCode } from '../i18n/translations';
import {cloudScopeHeaders} from './cloudSync';
import {scopedStorageKey} from '../db/indexedDb';
import { AppointmentRecord } from '../types/crm';

const DEVICE_TOKEN_KEY = 'mulkpro_push_device_token';

let swInitialized = false;

export function initServiceWorker(): void {
  if (isNativeIOS() || swInitialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  swInitialized = true;
  try {
    registerSW({ immediate: true });
  } catch {
    // Service worker registration unavailable
  }
}

function getOrCreateDeviceToken(): string {
  try {
    const existing = localStorage.getItem(scopedStorageKey(DEVICE_TOKEN_KEY));
    if (existing && existing.length >= 32) return existing;
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const created = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(scopedStorageKey(DEVICE_TOKEN_KEY), created);
    return created;
  } catch {
    throw new Error('Cihaz kimliği güvenli şekilde saklanamadı.');
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export interface PushStatusInfo {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  needsIosInstall: boolean;
  endpoint: string | null;
}

export function isIosRequiringInstall(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return isIOS && !isStandalone;
}

export async function getPushStatus(): Promise<PushStatusInfo> {
  if(isNativeIOS())return nativeReminderStatus();
  const needsIosInstall = isIosRequiringInstall();
  const supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  if (!supported) {
    return {
      supported: false,
      permission: 'unsupported',
      subscribed: false,
      needsIosInstall,
      endpoint: null,
    };
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return {
      supported: true,
      permission: Notification.permission,
      subscribed: Boolean(sub),
      needsIosInstall,
      endpoint: sub?.endpoint || null,
    };
  } catch {
    return {
      supported: true,
      permission: Notification.permission,
      subscribed: false,
      needsIosInstall,
      endpoint: null,
    };
  }
}

async function fetchVapidPublicKey(): Promise<string> {
  const res = await fetch('/api/push/config',{headers:cloudScopeHeaders()});
  if (!res.ok) throw new Error('Push config unavailable');
  const data = (await res.json()) as { publicKey?: string };
  if (!data.publicKey) throw new Error('Missing VAPID public key');
  return data.publicKey;
}

function buildReminderPayload(appointments: AppointmentRecord[], lang: LanguageCode) {
  const nowMs = Date.now();
  const labels = APPOINTMENT_TYPE_I18N[lang] || APPOINTMENT_TYPE_I18N.tr;
  return appointments
    .filter((a) => !a.completed && !a.deletedAt)
    .filter((a) => new Date(a.dateTime).getTime() + 15 * 60_000 >= nowMs)
    .slice(0, 200)
    .map((a) => ({
      id: a.id,
      title: labels[a.type] || a.type,
      typeLabel: labels[a.type] || a.type,
      dateTime: a.dateTime,
      reminderMinutesBefore: a.reminderMinutesBefore ?? 30,
      // No customer names, exact locations or appointment notes on the push server.
    }));
}

export async function enableBackgroundPush(
  appointments: AppointmentRecord[],
  lang: LanguageCode
): Promise<PushStatusInfo> {
  if(isNativeIOS())return enableNativeReminders(appointments,lang);
  initServiceWorker();
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    return getPushStatus();
  }

  const reg = await navigator.serviceWorker.ready;
  const publicKey = await fetchVapidPublicKey();
  const appServerKey = urlBase64ToUint8Array(publicKey);

  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // Re-subscribe if server VAPID key changed
    try {
      await sub.unsubscribe();
    } catch {
      // ignore
    }
  }

  sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: appServerKey,
  });

  const token = getOrCreateDeviceToken();
  const subRes = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: {
      ...cloudScopeHeaders(),
      'Content-Type': 'application/json',
      'X-Device-Token': token,
    },
    body: JSON.stringify({
      subscription: sub.toJSON(),
      lang,
    }),
  });
  if (!subRes.ok) throw new Error('Subscribe failed');

  await syncAppointmentRemindersToServer(appointments, lang);
  return getPushStatus();
}

export async function disableBackgroundPush(): Promise<PushStatusInfo> {
  if(isNativeIOS())return disableNativeReminders();
  if (!('serviceWorker' in navigator)) return getPushStatus();
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    const token = getOrCreateDeviceToken();
    try {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: {
      ...cloudScopeHeaders(),
          'Content-Type': 'application/json',
          'X-Device-Token': token,
        },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
    } catch {
      // ignore network error while unsubscribing locally
    }
    await sub.unsubscribe();
  }
  return getPushStatus();
}

export async function syncAppointmentRemindersToServer(
  appointments: AppointmentRecord[],
  lang: LanguageCode
): Promise<number> {
  if(isNativeIOS())return nativeSyncReminders(appointments,lang);
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted'
  ) {
    return 0;
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) return 0;

    const token = getOrCreateDeviceToken();
    const reminders = buildReminderPayload(appointments, lang);

    const res = await fetch('/api/push/reminders', {
      method: 'PUT',
      headers: {
      ...cloudScopeHeaders(),
        'Content-Type': 'application/json',
        'X-Device-Token': token,
      },
      body: JSON.stringify({
        endpoint: sub.endpoint,
        lang,
        reminders,
      }),
    });

    // If server restarted or doesn't recognize subscription, re-register seamlessly
    if (res.status === 404) {
      await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: {
      ...cloudScopeHeaders(),
          'Content-Type': 'application/json',
          'X-Device-Token': token,
        },
        body: JSON.stringify({
          subscription: sub.toJSON(),
          lang,
        }),
      });
      const retry = await fetch('/api/push/reminders', {
        method: 'PUT',
        headers: {
      ...cloudScopeHeaders(),
          'Content-Type': 'application/json',
          'X-Device-Token': token,
        },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          lang,
          reminders,
        }),
      });
      if (retry.ok) return reminders.length;
    }

    return res.ok ? reminders.length : 0;
  } catch {
    return 0;
  }
}

export async function sendTestBackgroundPush(lang: LanguageCode): Promise<boolean> {
  if(isNativeIOS())return testNativeReminder();
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return false;
  const token = getOrCreateDeviceToken();
  const res = await fetch('/api/push/test', {
    method: 'POST',
    headers: {
      ...cloudScopeHeaders(),
      'Content-Type': 'application/json',
      'X-Device-Token': token,
    },
    body: JSON.stringify({ endpoint: sub.endpoint, lang }),
  });
  return res.ok;
}

export async function showServiceWorkerNotification(
  title: string,
  body: string,
  tag: string
): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag,
        data: { url: '/?tab=calendar' },
      });
      return;
    }
  } catch {
    // Fallback below
  }
  try {
    new Notification(title, { body, icon: '/pwa-192x192.png', tag });
  } catch {
    // Notification constructor unsupported in this context
  }
}
