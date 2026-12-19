'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireAdmin, hashPassword, normalizePhone, setViewAs } from '@/lib/auth';
import { sql, setSetting } from '@/lib/db';
import { fromLocal } from '@/lib/time';
import { createRequest, updateJob, cancelJob, confirmSuggestedTime, announceRequest, syncJobCalendar } from '@/lib/jobs';
import { pushClient, syncFromNotion, notionEnabled } from '@/lib/notion';
import { googleEnabled, createCrewCalendar } from '@/lib/gcal';
import { sendText } from '@/lib/sms';

const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? '').trim();
  return v === '' ? null : v;
};
const nOrNull = (f: FormData, k: string) => {
  const v = s(f, k);
  return v === null ? null : Number(v.replace(/[$,]/g, ''));
};

// ---------- crews & people ----------
export async function addCrew(form: FormData) {
  await requireAdmin();
  const name = s(form, 'name');
  if (!name) return;
  const [c] = await sql`insert into crews (name, color, notion_name) values (${name}, ${s(form, 'color') || '#2563eb'}, ${s(form, 'notion_name') || name}) returning id`;
  if (googleEnabled()) {
    try {
      const calId = await createCrewCalendar(name);
      await sql`update crews set google_calendar_id = ${calId} where id = ${c.id}`;
    } catch (e: any) {
      await sql`insert into activity (kind, message, crew_id) values ('error', ${`Couldn't create Google Calendar for ${name}: ${e.message}`}, ${c.id})`;
    }
  }
  revalidatePath('/admin/crews');
}

export async function updateCrew(form: FormData) {
  await requireAdmin();
  const id = Number(form.get('id'));
  await sql`update crews set name = ${s(form, 'name')}, color = ${s(form, 'color') || '#2563eb'},
    notion_name = ${s(form, 'notion_name')}, google_calendar_id = ${s(form, 'google_calendar_id')} where id = ${id}`;
  revalidatePath('/admin/crews');
}

export async function makeCrewCalendar(form: FormData) {
  await requireAdmin();
  const id = Number(form.get('id'));
  const c = (await sql`select * from crews where id = ${id}`)[0];
  const calId = await createCrewCalendar(c.name);
  await sql`update crews set google_calendar_id = ${calId} where id = ${id}`;
  // Put existing scheduled jobs on the new calendar.
  for (const j of await sql`select id from jobs where crew_id = ${id} and status in ('scheduled','in_progress') and starts_at > now() - interval '1 day'`) {
    await syncJobCalendar(j.id);
  }
  revalidatePath('/admin/crews');
}

export async function addMember(_: any, form: FormData) {
  await requireAdmin();
  const name = s(form, 'name');
  const phone = normalizePhone(s(form, 'phone') || '');
  const pw = s(form, 'password') || '';
  if (!name || phone.length < 10 || pw.length < 4) return { error: 'Name, 10-digit phone, and a password of 4+ characters are required.' };
  try {
    await sql`insert into users (name, phone, password_hash, role, crew_id, lang)
      values (${name}, ${phone}, ${await hashPassword(pw)}, 'crew', ${Number(form.get('crew_id'))}, ${s(form, 'lang') || 'es'})`;
  } catch {
    return { error: 'That phone number already has a login.' };
  }
  revalidatePath('/admin/crews');
  return { ok: `Added ${name}. Their login is ${phone} / ${pw}` };
}

export async function updateMember(form: FormData) {
  await requireAdmin();
  const id = Number(form.get('id'));
  const pw = s(form, 'password');
  await sql`update users set crew_id = ${Number(form.get('crew_id')) || null}, lang = ${s(form, 'lang') || 'es'},
    active = ${form.get('active') === 'on'} where id = ${id} and role = 'crew'`;
  if (pw) await sql`update users set password_hash = ${await hashPassword(pw)} where id = ${id} and role = 'crew'`;
  revalidatePath('/admin/crews');
}

export async function sendLoginText(form: FormData) {
  await requireAdmin();
  const u = (await sql`select * from users where id = ${Number(form.get('id'))}`)[0];
  const url = process.env.APP_URL || '';
  await sendText(u.phone, u.lang === 'es'
    ? `Hola ${u.name}, esta es la app de horarios de ATX Cleaning: ${url}\nEntra con tu número de teléfono y la contraseña que te dio Havin.`
    : `Hi ${u.name}, here's the ATX Cleaning schedule app: ${url}\nLog in with your phone number and the password Havin gave you.`, `${u.name} (crew)`);
  revalidatePath('/admin/crews');
}

export async function viewAsCrew(form: FormData) {
  await requireAdmin();
  await setViewAs(Number(form.get('crew_id')));
  redirect('/crew');
}

export async function stopViewAs() {
  await requireAdmin();
  await setViewAs(null);
  redirect('/admin/crews');
}

// ---------- clients ----------
function clientFields(form: FormData) {
  return {
    name: s(form, 'name') || 'Unnamed',
    phone: s(form, 'phone'),
    email: s(form, 'email'),
    address: s(form, 'address'),
    bedrooms: nOrNull(form, 'bedrooms'),
    bathrooms: nOrNull(form, 'bathrooms'),
    sqft: nOrNull(form, 'sqft'),
    payment_pref: s(form, 'payment_pref'),
    notes: s(form, 'notes'),
    status: s(form, 'status'),
    tag: s(form, 'tag'),
    assigned_crew_id: Number(form.get('assigned_crew_id')) || null,
  };
}

export async function saveClient(form: FormData) {
  await requireAdmin();
  const id = Number(form.get('id')) || null;
  const f = clientFields(form);
  let cid = id;
  if (id) await sql`update clients set ${sql(f)}, updated_at = now() where id = ${id}`;
  else cid = (await sql`insert into clients ${sql(f)} returning id`)[0].id;
  await pushClient(cid!);
  redirect('/admin/clients?saved=1');
}

export async function setClientCrew(form: FormData) {
  await requireAdmin();
  const id = Number(form.get('id'));
  await sql`update clients set assigned_crew_id = ${Number(form.get('assigned_crew_id')) || null}, updated_at = now() where id = ${id}`;
  await pushClient(id);
  revalidatePath('/admin/clients');
}

// ---------- jobs ----------
function jobFields(form: FormData) {
  const date = s(form, 'date');
  const time = s(form, 'time') || '09:00';
  return {
    client_id: Number(form.get('client_id')) || null,
    starts_at: date ? fromLocal(date, time) : null,
    duration_min: Math.round((nOrNull(form, 'hours') ?? 3) * 60),
    clean_type: s(form, 'clean_type'),
    address: s(form, 'address'),
    addons: s(form, 'addons'),
    price: nOrNull(form, 'price'),
    pay_min: nOrNull(form, 'pay_min'),
    pay_max: nOrNull(form, 'pay_max') ?? nOrNull(form, 'pay_min'),
  };
}

export async function createJobRequest(form: FormData) {
  await requireAdmin();
  const f = jobFields(form);
  if (!f.starts_at) redirect('/admin/jobs/new?e=date');
  const client = f.client_id ? (await sql`select * from clients where id = ${f.client_id}`)[0] : null;
  const target = String(form.get('offer_to') || 'auto');
  const offered = target === 'all' ? null : target === 'auto' ? client?.assigned_crew_id ?? null : Number(target);
  const id = await createRequest({
    ...f, starts_at: f.starts_at!, address: f.address || client?.address || null, offered_to_crew_id: offered,
  });
  redirect(`/admin/jobs/${id}?created=1`);
}

export async function editJob(form: FormData) {
  await requireAdmin();
  const id = Number(form.get('id'));
  const f: any = jobFields(form);
  f.crew_id = Number(form.get('crew_id')) || null;
  f.status = s(form, 'status') || 'scheduled';
  f.cleaner_pay = nOrNull(form, 'cleaner_pay');
  f.hours = nOrNull(form, 'actual_hours');
  if (f.status === 'requested' || f.status === 'suggested') {
    f.offered_to_crew_id = f.crew_id;
    f.crew_id = null;
  }
  await updateJob(id, f);
  redirect(`/admin/jobs/${id}?saved=1`);
}

export async function resendRequest(form: FormData) {
  await requireAdmin();
  const id = Number(form.get('id'));
  const target = String(form.get('offer_to') || 'all');
  await sql`update jobs set offered_to_crew_id = ${target === 'all' ? null : Number(target)}, status = 'requested', crew_id = null where id = ${id}`;
  await announceRequest(id);
  redirect(`/admin/jobs/${id}?resent=1`);
}

export async function cancelJobAction(form: FormData) {
  await requireAdmin();
  const id = Number(form.get('id'));
  await cancelJob(id);
  redirect(`/admin/jobs/${id}`);
}

export async function confirmSlot(form: FormData) {
  await requireAdmin();
  const id = Number(form.get('id'));
  await confirmSuggestedTime(id, Number(form.get('suggestion_id')), new Date(String(form.get('slot'))));
  redirect(`/admin/jobs/${id}?confirmed=1`);
}

export async function markActivitySeen() {
  await requireAdmin();
  await sql`update activity set seen = true where not seen`;
  revalidatePath('/admin');
}

// ---------- sync ----------
export async function syncNow() {
  await requireAdmin();
  if (!notionEnabled()) redirect('/admin/settings?sync=off');
  const r = await syncFromNotion();
  for (const id of r.newRequests) await announceRequest(id);
  redirect(`/admin/settings?sync=${encodeURIComponent(`${r.clients} clients, ${r.jobs} cleanings updated`)}`);
}

export async function setTestMode(f: FormData) {
  await requireAdmin();
  const on = f.get('on') === 'true';
  await setSetting('test_mode', on);
  await sql`insert into activity (kind, message, seen) values ('settings', ${on ? 'You turned test mode on' : 'You turned test mode off. Texts now go to real crews and clients'}, true)`;
  revalidatePath('/admin', 'layout');
}
