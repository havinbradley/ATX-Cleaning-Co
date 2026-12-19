import 'server-only';
import webpush from 'web-push';
import { sql, getSetting, setSetting } from './db';

/**
 * Free push notifications to crews (and you) who turned them on in the app.
 * VAPID keys come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY if set, otherwise they are
 * generated once and kept in the settings table, so no extra setup is needed.
 */
type Keys = { publicKey: string; privateKey: string };
let cached: Keys | null = null;

export async function vapidKeys(): Promise<Keys> {
  if (cached) return cached;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cached = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    return cached;
  }
  let k = await getSetting<Keys>('vapid');
  if (!k) {
    const g = webpush.generateVAPIDKeys();
    await sql`insert into settings (key, value) values ('vapid', ${sql.json({ publicKey: g.publicKey, privateKey: g.privateKey })}) on conflict (key) do nothing`;
    k = (await getSetting<Keys>('vapid'))!;
  }
  cached = k;
  return k;
}

export async function saveSubscription(userId: number, sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  await sql`insert into push_subs (user_id, endpoint, p256dh, auth)
    values (${userId}, ${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth})
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`;
}

export async function removeSubscription(endpoint: string) {
  await sql`delete from push_subs where endpoint = ${endpoint}`;
}

/** Push to every device of the user(s) with this phone number. Returns how many devices got it. */
export async function pushToPhone(phone: string, body: string): Promise<number> {
  const digits = (phone || '').replace(/\D/g, '');
  const ten = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (!ten) return 0;
  const subs = await sql`select s.*, u.role from push_subs s join users u on u.id = s.user_id
    where u.phone = ${ten} and u.active`;
  if (!subs.length) return 0;
  const k = await vapidKeys();
  const subject = `mailto:noreply@${(process.env.APP_URL || 'https://app.atxcleaningco.com').replace(/^https?:\/\//, '').replace(/\/.*$/, '')}`;
  let sent = 0;
  for (const s of subs) {
    const payload = JSON.stringify({
      title: 'ATX Cleaning Co',
      body,
      url: s.role === 'admin' ? '/admin' : '/crew/requests',
    });
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload,
        { vapidDetails: { subject, publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 60 * 60 * 24 });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await removeSubscription(s.endpoint);
      else console.error('push', e?.statusCode, e?.body || e?.message);
    }
  }
  return sent;
}
