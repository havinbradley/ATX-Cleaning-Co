'use server';
import { currentUser } from '@/lib/auth';
import { saveSubscription, removeSubscription, pushToPhone } from '@/lib/push';

export async function savePushSub(sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  const u = await currentUser();
  if (!u || !sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return { ok: false };
  await saveSubscription(u.id, sub);
  return { ok: true };
}

export async function removePushSub(endpoint: string) {
  const u = await currentUser();
  if (!u) return { ok: false };
  await removeSubscription(endpoint);
  return { ok: true };
}

export async function testPush() {
  const u = await currentUser();
  if (!u) return { sent: 0 };
  const sent = await pushToPhone(u.phone, u.lang === 'es'
    ? 'Las notificaciones de ATX Cleaning están activadas.'
    : 'ATX Cleaning notifications are on. You’ll get one here for new jobs and changes.');
  return { sent };
}
