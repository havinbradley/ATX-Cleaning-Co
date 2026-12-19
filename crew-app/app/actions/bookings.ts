'use server';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { approveBooking, declineBooking, getRules, saveRules, ExistingMode } from '@/lib/booking';

const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? '').trim();
  return v === '' ? null : v;
};
const n = (f: FormData, k: string) => {
  const v = s(f, k);
  if (v === null) return null;
  const x = Number(v.replace(/[$,%]/g, ''));
  return Number.isFinite(x) ? x : null;
};

export async function approveBookingAction(form: FormData) {
  await requireAdmin();
  const id = Number(form.get('id'));
  const hours = n(form, 'hours');
  const jobId = await approveBooking(id, {
    crewId: Number(form.get('crew_id')) || null,
    schedule: form.get('mode') === 'schedule',
    price: n(form, 'price'),
    durationMin: hours ? Math.round(hours * 60) : null,
    payMin: n(form, 'pay_min'),
    payMax: n(form, 'pay_max') ?? n(form, 'pay_min'),
    makeRegular: form.get('make_regular') === 'on',
    linkClientId: Number(form.get('link_client_id')) || null,
  });
  if (!jobId) redirect(`/admin/bookings/${id}?e=done`);
  redirect(`/admin/jobs/${jobId}?approved=1`);
}

export async function declineBookingAction(form: FormData) {
  await requireAdmin();
  const id = Number(form.get('id'));
  await declineBooking(id, s(form, 'reason'), form.get('text_client') === 'on');
  redirect('/admin?declined=1');
}

export async function saveBookingRules(form: FormData) {
  await requireAdmin();
  const r = await getRules();
  const time = (k: string, d: string) => (/^\d{2}:\d{2}$/.test(s(form, k) || '') ? s(form, k)! : d);
  const mode = s(form, 'existingMode') as ExistingMode;
  await saveRules({
    enabled: form.get('enabled') === 'on',
    existingMode: ['request', 'schedule', 'approve'].includes(mode) ? mode : r.existingMode,
    days: form.getAll('days').map(Number).filter((d) => d >= 0 && d <= 6),
    firstStart: time('firstStart', r.firstStart),
    lastEnd: time('lastEnd', r.lastEnd),
    stepMin: Math.max(15, n(form, 'stepMin') ?? r.stepMin),
    bufferMin: Math.max(0, n(form, 'bufferMin') ?? r.bufferMin),
    minNoticeHours: Math.max(0, n(form, 'minNoticeHours') ?? r.minNoticeHours),
    horizonDays: Math.min(90, Math.max(1, n(form, 'horizonDays') ?? r.horizonDays)),
    crewPayPct: n(form, 'crewPayPct'),
    closedDates: [...String(form.get('closedDates') || '').matchAll(/\d{4}-\d{2}-\d{2}/g)].map((m) => m[0]),
  });
  redirect('/admin/settings?rules=1');
}
