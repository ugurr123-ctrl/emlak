import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as webpush from 'web-push';
import {installCloudCRM} from './server/cloud-crm.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(process.env.MULKPRO_DATA_DIR || path.join(__dirname, '.data'));

// ---------------------------------------------------------------------------
// VAPID Configuration (process.env first; in-memory fallback if not yet set)
// ---------------------------------------------------------------------------
let vapidPublicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
let vapidPrivateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
const vapidSubject = (process.env.VAPID_SUBJECT || 'mailto:bildirim@mulkpro.app').trim();
let vapidPersistent = false;

if (vapidPublicKey && vapidPrivateKey) {
  vapidPersistent = true;
} else {
  // Stable keys prevent all subscriptions from breaking after a process restart.
  const keyPath = path.join(DATA_DIR, 'vapid.json');
  try {
    fs.mkdirSync(DATA_DIR, {recursive: true, mode: 0o700});
    if (!fs.existsSync(keyPath)) {
      const generated = webpush.generateVAPIDKeys();
      try { fs.writeFileSync(keyPath, JSON.stringify(generated), {flag: 'wx', mode: 0o600}); }
      catch (err) { if (!fs.existsSync(keyPath)) throw err; }
    }
    const stored = JSON.parse(fs.readFileSync(keyPath, 'utf-8'));
    if (!stored.publicKey || !stored.privateKey) throw new Error('Invalid VAPID file');
    vapidPublicKey = stored.publicKey;
    vapidPrivateKey = stored.privateKey;
    vapidPersistent = true;
  } catch {
    const generated = webpush.generateVAPIDKeys();
    vapidPublicKey = generated.publicKey;
    vapidPrivateKey = generated.privateKey;
    vapidPersistent = false;
    console.warn('Push keys cannot be persisted; background subscriptions require stable storage.');
  }
}

webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

// ---------------------------------------------------------------------------
// Types & Confined Persistence Store (Non-secret reminders & push endpoints)
// ---------------------------------------------------------------------------
interface StoredPushSubscription {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

interface ScheduledReminder {
  id: string;
  title: string;
  typeLabel: string;
  dateTime: string;
  reminderMinutesBefore: number;
  locationNote?: string;
  sent: boolean;
}

interface DevicePushRecord {
  id: string;
  deviceTokenHash: string;
  lang: string;
  subscription: StoredPushSubscription;
  reminders: ScheduledReminder[];
  updatedAt: string;
}

interface PushStoreFile {
  version: 1;
  records: DevicePushRecord[];
}

const STORE_PATH = path.resolve(DATA_DIR, 'push-reminders.json');

let storeRecords: DevicePushRecord[] = [];

function loadStore(): void {
  try {
    if (!fs.existsSync(STORE_PATH)) return;
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PushStoreFile>;
    if (Array.isArray(parsed.records)) {
      storeRecords = parsed.records;
    }
  } catch {
    storeRecords = [];
  }
}

function saveStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    const payload: PushStoreFile = { version: 1, records: storeRecords };
    const temporary = STORE_PATH + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(payload), {encoding:'utf-8', mode:0o600});
    fs.renameSync(temporary, STORE_PATH);
  } catch (err) {
    console.error('[PushStore] Failed to persist reminders:', err);
  }
}

loadStore();

// ---------------------------------------------------------------------------
// Security Validation Helpers (SSRF allowlist, token verification, sanitizing)
// ---------------------------------------------------------------------------
const ALLOWED_PUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'jmt17.google.com',
  'push.services.mozilla.com',
  '.push.services.mozilla.com',
  '.notify.windows.com',
  '.push.apple.com',
  'web.push.apple.com',
  'push.api.opera.com',
  'webpush.push.samsung.com',
];

function isAllowedPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length < 16 || endpoint.length > 2048) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;

  const host = parsed.hostname.toLowerCase();
  // Reject raw IPv4, IPv6, localhost, or private/link-local hostnames
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(':')
  ) {
    return false;
  }

  return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) =>
    suffix.startsWith('.') ? host.endsWith(suffix) : host === suffix
  );
}

function isValidBase64Url(val: unknown, maxLen = 256): val is string {
  return (
    typeof val === 'string' &&
    val.length >= 16 &&
    val.length <= maxLen &&
    /^[A-Za-z0-9\-_=+/]+$/.test(val)
  );
}

function parseSubscription(raw: unknown): StoredPushSubscription | null {
  if (!raw || typeof raw !== 'object') return null;
  const sub = raw as Record<string, unknown>;
  if (!isAllowedPushEndpoint(sub.endpoint)) return null;
  const keys = sub.keys as Record<string, unknown> | undefined;
  if (!keys || typeof keys !== 'object') return null;
  if (!isValidBase64Url(keys.p256dh) || !isValidBase64Url(keys.auth, 128)) return null;
  return {
    endpoint: sub.endpoint,
    expirationTime: typeof sub.expirationTime === 'number' ? sub.expirationTime : null,
    keys: {
      p256dh: keys.p256dh,
      auth: keys.auth,
    },
  };
}

function getDeviceTokenHash(req: express.Request): string | null {
  const token = req.header('x-device-token');
  if (!token || typeof token !== 'string' || token.length < 32 || token.length > 128) {
    return null;
  }
  if (!/^[a-fA-F0-9\-_]+$/.test(token)) return null;
  return crypto.createHash('sha256').update(token).digest('hex');
}

function hashesEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function parseReminders(raw: unknown): ScheduledReminder[] | null {
  if (!Array.isArray(raw) || raw.length > 200) return null;
  const out: ScheduledReminder[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = sanitizeText(r.id, 80);
    const title = sanitizeText(r.title, 160);
    const typeLabel = sanitizeText(r.typeLabel, 60);
    const dateTime = typeof r.dateTime === 'string' ? r.dateTime : '';
    const parsedDate = new Date(dateTime);
    if (!id || !title || Number.isNaN(parsedDate.getTime())) continue;

    const rawMin = Number(r.reminderMinutesBefore);
    const reminderMinutesBefore = Number.isFinite(rawMin)
      ? Math.max(0, Math.min(10080, Math.round(rawMin)))
      : 30;
    const locationNote = sanitizeText(r.locationNote, 160) || undefined;

    out.push({
      id,
      title,
      typeLabel: typeLabel || 'Randevu',
      dateTime: parsedDate.toISOString(),
      reminderMinutesBefore,
      locationNote,
      sent: false,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Background Reminder Dispatcher (Runs even when all browser tabs are closed)
// ---------------------------------------------------------------------------
const PUSH_COPY: Record<
  string,
  {
    locale: string;
    reminderPrefix: string;
    startingNow: string;
    minsLeft: (m: number) => string;
    hoursLeft: (h: number) => string;
    testTitle: string;
    testBody: string;
  }
> = {
  tr: {
    locale: 'tr-TR',
    reminderPrefix: 'Randevu Hatırlatıcı',
    startingNow: 'Şimdi başlıyor',
    minsLeft: (m) => `${m} dk kaldı`,
    hoursLeft: (h) => `${h} saat kaldı`,
    testTitle: 'MülkPro Arka Plan Bildirimi Aktif',
    testBody: 'Uygulama kapalıyken bile yaklaşan randevularınız size bu şekilde bildirilecektir.',
  },
  en: {
    locale: 'en-US',
    reminderPrefix: 'Appointment Reminder',
    startingNow: 'Starting now',
    minsLeft: (m) => `in ${m} min`,
    hoursLeft: (h) => `in ${h} hr`,
    testTitle: 'MülkPro Background Alerts Active',
    testBody: 'Upcoming appointments will notify you like this even when the app is closed.',
  },
  de: {
    locale: 'de-DE',
    reminderPrefix: 'Terminerinnerung',
    startingNow: 'Beginnt jetzt',
    minsLeft: (m) => `in ${m} Min.`,
    hoursLeft: (h) => `in ${h} Std.`,
    testTitle: 'MülkPro Hintergrundbenachrichtigungen aktiv',
    testBody: 'Anstehende Termine werden Ihnen auch bei geschlossener App so gemeldet.',
  },
  ar: {
    locale: 'ar-SA',
    reminderPrefix: 'تذكير بالموعد',
    startingNow: 'يبدأ الآن',
    minsLeft: (m) => `بعد ${m} دقيقة`,
    hoursLeft: (h) => `بعد ${h} ساعة`,
    testTitle: 'إشعارات الخلفية مفعّلة في MülkPro',
    testBody: 'سيتم تنبيهك بالمواعيد القادمة بهذه الطريقة حتى عند إغلاق التطبيق.',
  },
  ru: {
    locale: 'ru-RU',
    reminderPrefix: 'Напоминание о встрече',
    startingNow: 'Начинается сейчас',
    minsLeft: (m) => `через ${m} мин`,
    hoursLeft: (h) => `через ${h} ч`,
    testTitle: 'Фоновые уведомления MülkPro активны',
    testBody: 'Предстоящие встречи будут приходить так же, даже когда приложение закрыто.',
  },
  fr: {
    locale: 'fr-FR',
    reminderPrefix: 'Rappel de rendez-vous',
    startingNow: 'Commence maintenant',
    minsLeft: (m) => `dans ${m} min`,
    hoursLeft: (h) => `dans ${h} h`,
    testTitle: 'Notifications en arrière-plan MülkPro actives',
    testBody: 'Vos rendez-vous à venir vous seront notifiés ainsi même application fermée.',
  },
  es: {
    locale: 'es-ES',
    reminderPrefix: 'Recordatorio de cita',
    startingNow: 'Comienza ahora',
    minsLeft: (m) => `en ${m} min`,
    hoursLeft: (h) => `en ${h} h`,
    testTitle: 'Notificaciones en segundo plano activas',
    testBody: 'Tus próximas citas te avisarán así incluso cuando la aplicación esté cerrada.',
  },
  az: {
    locale: 'az-AZ',
    reminderPrefix: 'Görüş Xatırladıcısı',
    startingNow: 'İndi başlayır',
    minsLeft: (m) => `${m} dəq qaldı`,
    hoursLeft: (h) => `${h} saat qaldı`,
    testTitle: 'MülkPro Arxa Plan Bildirişləri Aktivdir',
    testBody: 'Tətbiq bağlı olduqda belə yaxınlaşan görüşləriniz sizə belə bildiriləcək.',
  },
};

function resolveLang(raw: unknown): string {
  if (typeof raw === 'string' && raw in PUSH_COPY) return raw;
  return 'tr';
}

function formatLocalTime(iso: string, locale: string): string {
  try {
    return new Date(iso).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

let isDispatching = false;

async function dispatchDueReminders(): Promise<void> {
  if (isDispatching || storeRecords.length === 0) return;
  isDispatching = true;
  try {
    const nowMs = Date.now();
    let dirty = false;
    const expiredEndpoints = new Set<string>();

    for (const rec of storeRecords) {
      // Prune reminders older than 24h past appointment time
      const beforeLen = rec.reminders.length;
      rec.reminders = rec.reminders.filter(
        (r) => new Date(r.dateTime).getTime() + 24 * 3600_000 > nowMs
      );
      if (rec.reminders.length !== beforeLen) dirty = true;

      for (const rem of rec.reminders) {
        if (rem.sent) continue;
        const apptMs = new Date(rem.dateTime).getTime();
        const triggerMs = apptMs - rem.reminderMinutesBefore * 60_000;

        // Fire when within reminder lead window and not more than 15 minutes past appointment start
        if (triggerMs <= nowMs && apptMs + 15 * 60_000 >= nowMs) {

          const copy = PUSH_COPY[resolveLang(rec.lang)];
          const timeStr = formatLocalTime(rem.dateTime, copy.locale);
          const minsUntil = Math.max(0, Math.round((apptMs - nowMs) / 60_000));
          const leadText =
            minsUntil <= 1
              ? copy.startingNow
              : minsUntil < 60
                ? copy.minsLeft(minsUntil)
                : copy.hoursLeft(Math.round(minsUntil / 60));

          const bodyParts = [
            `${rem.typeLabel} · ${timeStr} (${leadText})`,
            rem.locationNote ? rem.locationNote : '',
          ].filter(Boolean);

          const payload = JSON.stringify({
            title: `${copy.reminderPrefix}: ${rem.title}`,
            body: bodyParts.join(' — '),
            tag: `mulkpro-appt-${rem.id}`,
            appointmentId: rem.id,
            url: '/?tab=calendar',
          });

          try {
            await webpush.sendNotification(rec.subscription, payload, {
              TTL: 3600,
              urgency: 'high',
            });
            rem.sent = true;
            dirty = true;
          } catch (err: unknown) {
            const statusCode =
              err && typeof err === 'object' && 'statusCode' in err
                ? Number((err as { statusCode?: number }).statusCode)
                : 0;
            if (statusCode === 404 || statusCode === 410) {
              expiredEndpoints.add(rec.subscription.endpoint);
            } else {
              console.error('[WebPush] Send error:', statusCode || err);
            }
          }
        }
      }
    }

    if (expiredEndpoints.size > 0) {
      storeRecords = storeRecords.filter((r) => !expiredEndpoints.has(r.subscription.endpoint));
      dirty = true;
    }

    if (dirty) saveStore();
  } finally {
    isDispatching = false;
  }
}

setInterval(() => {
  void dispatchDueReminders();
}, 15_000);

// ---------------------------------------------------------------------------
// Express App & API Routes
// ---------------------------------------------------------------------------
async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  installCloudCRM(app, DATA_DIR);
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/push/config', (_req, res) => {
    res.json({
      publicKey: vapidPublicKey,
      vapidPersistent,
    });
  });

  app.post('/api/push/subscribe', (req, res) => {
    const tokenHash = getDeviceTokenHash(req);
    if (!tokenHash) {
      res.status(401).json({ error: 'Geçersiz cihaz anahtarı.' });
      return;
    }

    const subscription = parseSubscription(req.body?.subscription);
    if (!subscription) {
      res.status(400).json({ error: 'Geçersiz push abonelik verisi.' });
      return;
    }

    const lang = resolveLang(req.body?.lang);
    const existing = storeRecords.find((r) => r.subscription.endpoint === subscription.endpoint);
    if (existing) {
      if (!hashesEqual(existing.deviceTokenHash, tokenHash)) {
        existing.reminders = [];
      }
      existing.deviceTokenHash = tokenHash;
      existing.lang = lang;
      existing.subscription = subscription;
      existing.updatedAt = new Date().toISOString();
    } else {
      storeRecords.push({
        id: crypto.randomUUID(),
        deviceTokenHash: tokenHash,
        lang,
        subscription,
        reminders: [],
        updatedAt: new Date().toISOString(),
      });
    }

    saveStore();
    res.json({ ok: true });
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    const tokenHash = getDeviceTokenHash(req);
    if (!tokenHash) {
      res.status(401).json({ error: 'Geçersiz cihaz anahtarı.' });
      return;
    }
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    const before = storeRecords.length;
    storeRecords = storeRecords.filter(
      (r) => !(r.subscription.endpoint === endpoint && hashesEqual(r.deviceTokenHash, tokenHash))
    );
    if (storeRecords.length !== before) saveStore();
    res.json({ ok: true });
  });

  app.put('/api/push/reminders', (req, res) => {
    const tokenHash = getDeviceTokenHash(req);
    if (!tokenHash) {
      res.status(401).json({ error: 'Geçersiz cihaz anahtarı.' });
      return;
    }
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    const reminders = parseReminders(req.body?.reminders);
    if (!endpoint || !reminders) {
      res.status(400).json({ error: 'Geçersiz hatırlatıcı listesi.' });
      return;
    }

    const record = storeRecords.find(
      (r) => r.subscription.endpoint === endpoint && hashesEqual(r.deviceTokenHash, tokenHash)
    );
    if (!record) {
      res.status(404).json({ error: 'Push aboneliği bulunamadı.' });
      return;
    }

    if (req.body?.lang) {
      record.lang = resolveLang(req.body.lang);
    }

    // Preserve sent flag if appointment time & lead time did not change
    const prevMap = new Map(record.reminders.map((r) => [r.id, r]));
    record.reminders = reminders.map((next) => {
      const prev = prevMap.get(next.id);
      if (
        prev &&
        prev.sent &&
        prev.dateTime === next.dateTime &&
        prev.reminderMinutesBefore === next.reminderMinutesBefore
      ) {
        return { ...next, sent: true };
      }
      return next;
    });
    record.updatedAt = new Date().toISOString();
    saveStore();

    // Immediately check if any newly added reminder is already due
    void dispatchDueReminders();

    res.json({ ok: true, count: record.reminders.length });
  });

  app.post('/api/push/test', async (req, res) => {
    const tokenHash = getDeviceTokenHash(req);
    if (!tokenHash) {
      res.status(401).json({ error: 'Geçersiz cihaz anahtarı.' });
      return;
    }
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    const record = storeRecords.find(
      (r) => r.subscription.endpoint === endpoint && hashesEqual(r.deviceTokenHash, tokenHash)
    );
    if (!record) {
      res.status(404).json({ error: 'Aktif arka plan bildirim aboneliği bulunamadı.' });
      return;
    }

    const copy = PUSH_COPY[resolveLang(req.body?.lang || record.lang)];
    const payload = JSON.stringify({
      title: copy.testTitle,
      body: copy.testBody,
      tag: 'mulkpro-test-notification',
      url: '/?tab=calendar',
    });

    try {
      await webpush.sendNotification(record.subscription, payload, {
        TTL: 300,
        urgency: 'high',
      });
      res.json({ ok: true });
    } catch (err: unknown) {
      const statusCode =
        err && typeof err === 'object' && 'statusCode' in err
          ? Number((err as { statusCode?: number }).statusCode)
          : 500;
      if (statusCode === 404 || statusCode === 410) {
        storeRecords = storeRecords.filter((r) => r.id !== record.id);
        saveStore();
      }
      res.status(502).json({ error: 'Bildirim sunucusuna iletilemedi. Lütfen aboneliği yenileyin.' });
    }
  });

  // Frontend serving: Vite middleware in dev, static dist in prod
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MülkPro server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
