import * as webpush from 'web-push';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { notificationPreferences, pushSubscriptions } from '../db/schema.ts';

export type PushCategory = 'reminders' | 'activity' | 'important';

let vapidConfigured = false;
let vapidCheckAttempted = false;

export function getVapidPublicKey(): string {
  return (process.env.VAPID_PUBLIC_KEY || '').trim();
}

export function isWebPushConfigured(): boolean {
  const pub = getVapidPublicKey();
  const priv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || '').trim() || 'mailto:support@nutrimind.app';
  if (!pub || !priv) return false;

  if (!vapidCheckAttempted) {
    vapidCheckAttempted = true;
    try {
      webpush.setVapidDetails(subject, pub, priv);
      vapidConfigured = true;
    } catch (err) {
      console.error('Invalid VAPID configuration:', err);
      vapidConfigured = false;
    }
  }
  return vapidConfigured;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  icon?: string;
  badge?: string;
}

export async function sendPushToUser(params: {
  userId: number;
  category: PushCategory;
  payload: PushNotificationPayload;
  ignorePreference?: boolean;
}): Promise<{ delivered: number; deactivated: number; attempted: number; configured: boolean }> {
  if (!isWebPushConfigured()) {
    return { delivered: 0, deactivated: 0, attempted: 0, configured: false };
  }

  if (!params.ignorePreference) {
    const prefRows = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, params.userId))
      .limit(1);
    const prefs = prefRows[0];
    if (prefs) {
      if (!prefs.browserPushEnabled) {
        return { delivered: 0, deactivated: 0, attempted: 0, configured: true };
      }
      const allowed =
        params.category === 'reminders'
          ? prefs.pushRemindersEnabled
          : params.category === 'activity'
            ? prefs.pushActivityEnabled
            : prefs.pushImportantEnabled;
      if (!allowed) {
        return { delivered: 0, deactivated: 0, attempted: 0, configured: true };
      }
    }
  }

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, params.userId), eq(pushSubscriptions.active, true)));

  if (subs.length === 0) {
    return { delivered: 0, deactivated: 0, attempted: 0, configured: true };
  }

  const serialized = JSON.stringify({
    title: params.payload.title,
    body: params.payload.body,
    url: params.payload.url || '/notifications',
    tag: params.payload.tag || 'nutrimind-reminder',
    icon: params.payload.icon || '/pwa-192x192.png',
    badge: params.payload.badge || '/pwa-192x192.png',
  });

  let delivered = 0;
  let deactivated = 0;

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          serialized,
          { TTL: 3600 }
        );
        delivered += 1;
        await db
          .update(pushSubscriptions)
          .set({ lastUsedAt: new Date() })
          .where(eq(pushSubscriptions.id, sub.id));
      } catch (err: unknown) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          deactivated += 1;
          await db
            .update(pushSubscriptions)
            .set({ active: false })
            .where(eq(pushSubscriptions.id, sub.id));
        }
      }
    })
  );

  return { delivered, deactivated, attempted: subs.length, configured: true };
}
