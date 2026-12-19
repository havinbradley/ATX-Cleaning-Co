import 'server-only';
import { sql, getSetting, setSetting, ensureSchema } from './db';
import { calendarItems, getJob, syncJobCalendar, announceRequest } from './jobs';
import { pushClient, pushJob, pushBooking } from './notion';
import { notifyAdmin, textCrew } from './notify';
import { sendText } from './sms';
import { quote, Quote, SIZES, SERVICES, SizeKey } from './pricing';
import { normalizePhone } from './auth';
import { addDaysKey, fmtDateTime, fmtDayKey, fmtTime, fromLocal, todayKey } from './time';

// ---------- rules you set on the Settings page ----------
export type ExistingMode = 'request' | 'schedule' | 'approve';
export type BookingRules = {
  enabled: boolean;
  existingMode: ExistingMode; // what happens when a client we already know books
  days: number[]; // 0 = Sunday … 6 = Saturday
  firstStart: string; // "08:00": earliest start
  lastEnd: string; // "18:00": job must finish by
  stepMin: number; // start times offered every N minutes
  bufferMin: number; // travel time kept free before and after every job
  minNoticeHours: number;
  horizonDays: number;
  crewPayPct: number | null; // crew pay as a % of price for online bookings
  closedDates: string[]; // "2026-12-25": no bookings that day (holidays, days off)
};

export const DEFAULT_RULES: BookingRules = {
  enabled: true,
  existingMode: 'request',
  days: [1, 2, 3, 4, 5, 6],
  firstStart: '08:00',
  lastEnd: '18:00',
  stepMin: 30,
  bufferMin: 30,
  minNoticeHours: 24,
  horizonDays: 21,
  crewPayPct: null,
  closedDates: [],
};

export async function getRules(): Promise<BookingRules> {
  return { ...DEFAULT_RULES, ...((await getSetting<Partial<BookingRules>>('booking_rules')) || {}) };
}

export async function saveRules(r: BookingRules) {
  await setSetting('booking_rules', r);
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};
const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

// ---------- recognizing clients ----------
/** Match by phone (last 10 digits) or email. Prefers a client who has a regular crew. */
export async function findClient(phone?: string | null, email?: string | null) {
  await ensureSchema();
  const p = normalizePhone(phone || '').slice(-10);
  const e = (email || '').trim().toLowerCase();
  if (p.length < 10 && !e) return null;
  const rows = await sql`select * from clients
    where (${p.length === 10} and right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = ${p})
       or (${e !== ''} and lower(trim(coalesce(email, ''))) = ${e})
    order by (assigned_crew_id is not null) desc, (right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = ${p}) desc, id
    limit 1`;
  return rows[0] ?? null;
}

// ---------- open time slots ----------
type Busy = { start: number; end: number };

/** Every crew's busy time (ATX jobs, held requests and bookings, their own jobs, Google), by crew. */
async function busyByCrew(crewIds: number[], from: Date, to: Date) {
  const map = new Map<number, Busy[]>(crewIds.map((id) => [id, []]));
  if (!crewIds.length) return map;
  for (const i of await calendarItems(crewIds, from, to)) {
    if (i.crewId != null && map.has(i.crewId)) map.get(i.crewId)!.push({ start: i.start.getTime(), end: i.end.getTime() });
  }
  // Requests already offered to one crew hold that crew's time until they answer.
  const held = await sql`select offered_to_crew_id as crew_id, starts_at, duration_min from jobs
    where status in ('requested','suggested') and offered_to_crew_id = any(${crewIds})
      and starts_at >= ${new Date(from.getTime() - 864e5)} and starts_at < ${to}`;
  // So do online bookings waiting on your approval.
  const pending = await sql`select crew_id, starts_at, duration_min from bookings
    where status = 'pending' and crew_id = any(${crewIds})
      and starts_at >= ${new Date(from.getTime() - 864e5)} and starts_at < ${to}`;
  for (const h of [...held, ...pending]) {
    const s = new Date(h.starts_at).getTime();
    map.get(h.crew_id)?.push({ start: s, end: s + h.duration_min * 60000 });
  }
  return map;
}

export type DaySlots = { date: string; label: string; slots: { time: string; label: string; crews: number[] }[] };

/**
 * Start times when at least one eligible crew is free for the whole job,
 * with the travel buffer clear on both sides.
 */
export async function openSlots(opts: { minutes: number; crewIds: number[]; rules: BookingRules; onlyDate?: string }) {
  const { minutes, crewIds, rules } = opts;
  const out: DaySlots[] = [];
  if (!crewIds.length || minutes <= 0) return out;
  const today = todayKey();
  const firstDay = opts.onlyDate ?? today;
  const nDays = opts.onlyDate ? 1 : rules.horizonDays + 1;
  const from = fromLocal(firstDay, '00:00');
  const to = fromLocal(addDaysKey(firstDay, nDays), '00:00');
  const busy = await busyByCrew(crewIds, from, to);
  const earliest = Date.now() + rules.minNoticeHours * 3600000;
  const buf = rules.bufferMin * 60000;
  const dur = minutes * 60000;
  const first = toMin(rules.firstStart);
  const last = toMin(rules.lastEnd);
  const step = Math.max(15, rules.stepMin);

  for (let d = 0; d < nDays; d++) {
    const date = addDaysKey(firstDay, d);
    if (opts.onlyDate == null && date > addDaysKey(today, rules.horizonDays)) break;
    const [y, m, dd] = date.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, dd)).getUTCDay();
    if (!rules.days.includes(dow) || rules.closedDates.includes(date)) continue;
    const day: DaySlots = { date, label: fmtDayKey(date), slots: [] };
    for (let t = first; t + minutes <= last; t += step) {
      const start = fromLocal(date, toHHMM(t)).getTime();
      if (start < earliest) continue;
      const lo = start - buf;
      const hi = start + dur + buf;
      const free = crewIds.filter((c) => !(busy.get(c) || []).some((b) => b.start < hi && b.end > lo));
      if (free.length) day.slots.push({ time: toHHMM(t), label: fmtTime(new Date(start)), crews: free });
    }
    if (day.slots.length) out.push(day);
  }
  return out;
}

/** Which crews a booking can go to: a known client's regular crew, otherwise every active crew. */
async function eligibleCrews(client: any | null) {
  const active = (await sql`select id from crews where active order by id`).map((c) => c.id as number);
  if (client?.assigned_crew_id && active.includes(client.assigned_crew_id)) {
    return { crewIds: [client.assigned_crew_id as number], regular: true, all: active };
  }
  return { crewIds: active, regular: false, all: active };
}

// ---------- existing clients ----------
function sizeFromClient(c: any): SizeKey | null {
  const bd = Number(c?.bedrooms);
  if (!bd) return null;
  return bd <= 1 ? 'studio' : bd === 2 ? '2br' : bd === 3 ? '3br' : bd === 4 ? '4br' : '5br';
}

/**
 * The client's most recent price for this kind of clean, from Notion history and jobs you entered.
 * Online bookings are skipped because their price includes that visit's add-ons.
 */
async function usualPrice(clientId: number, cleanType: string) {
  const r = await sql`select price from jobs where client_id = ${clientId} and clean_type = ${cleanType}
    and source <> 'online' and price is not null and price > 0 and status <> 'cancelled' order by starts_at desc nulls last limit 1`;
  return r.length ? Number(r[0].price) : null;
}

/** "Booked with us before?" lookup: is this phone a client, and what do they usually pay. */
export async function lookupClient(phone: string) {
  const client = await findClient(phone, null);
  if (!client) return { ok: true as const, found: false };
  const prices: Record<string, number | null> = {};
  for (const svc of SERVICES) prices[svc.key] = await usualPrice(client.id, svc.cleanType);
  return { ok: true as const, found: true, size: sizeFromClient(client), prices, hasAddress: !!client.address };
}

/** Existing clients get their usual price for that clean type, no size or frequency questions. */
async function quoteFor(input: any, client: any | null) {
  if (input.existing && client) {
    const svc = SERVICES.find((x) => x.key === input.service);
    const size = sizeFromClient(client) ?? (SIZES.some((x) => x.key === input.size) ? input.size : '2br');
    const basePrice = svc ? await usualPrice(client.id, svc.cleanType) : null;
    return quote({ ...input, size, basePrice, frequency: 'once' });
  }
  return quote(input);
}

export async function availability(input: any) {
  const rules = await getRules();
  if (!rules.enabled) return { ok: false as const, error: 'Online booking is paused. Text us at (512) 766-8702.' };
  const client = await findClient(input.phone, input.email);
  const q = await quoteFor(input, client);
  if (!q.ok) return q;
  const el = await eligibleCrews(client);
  let days = await openSlots({ minutes: q.minutes, crewIds: el.crewIds, rules });
  // A regular crew that's booked solid shouldn't leave a good client with nothing to pick.
  if (!days.length && el.regular) days = await openSlots({ minutes: q.minutes, crewIds: el.all, rules });
  return {
    ok: true as const,
    quote: publicQuote(q),
    days: days.map((d) => ({ date: d.date, label: d.label, slots: d.slots.map(({ time, label }) => ({ time, label })) })),
  };
}

function publicQuote(q: Quote) {
  return { price: q.price, startingAt: q.startingAt, hours: Math.round((q.minutes / 60) * 10) / 10, lines: q.lines };
}

// ---------- submitting a booking ----------
export type BookingInput = {
  service: string; size: string; addons?: Record<string, number> | string[]; frequency?: string;
  name: string; phone: string; email?: string; address?: string; notes?: string; payment_pref?: string;
  date: string; time: string; existing?: boolean;
};

const clean = (v: any, max = 500) => {
  const s = String(v ?? '').trim().slice(0, max);
  return s === '' ? null : s;
};

export async function submitBooking(input: BookingInput) {
  const rules = await getRules();
  if (!rules.enabled) return { ok: false as const, error: 'Online booking is paused. Text us at (512) 766-8702.' };
  const phone = normalizePhone(input.phone || '').slice(-10);
  const email = clean(input.email, 200)?.toLowerCase() ?? null;
  const client = await findClient(phone, email);
  const q = await quoteFor(input, client);
  if (!q.ok) return q;
  const name = clean(input.name, 120) ?? (input.existing && client ? client.name : null);
  if (!name) return { ok: false as const, error: 'Please add your name.' };
  if (phone.length !== 10) return { ok: false as const, error: 'Please add a 10-digit phone number.' };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false as const, error: 'That email doesn’t look right.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date || '') || !/^\d{2}:\d{2}$/.test(input.time || '')) {
    return { ok: false as const, error: 'Pick a date and time.' };
  }

  const address = clean(input.address, 300) ?? client?.address ?? null;
  if (!address) return { ok: false as const, error: 'Please add the address for the clean.' };

  // Re-check the slot right now, in case someone else just took it.
  const el = await eligibleCrews(client);
  let day = (await openSlots({ minutes: q.minutes, crewIds: el.crewIds, rules, onlyDate: input.date }))[0];
  let slot = day?.slots.find((s) => s.time === input.time);
  if (!slot && el.regular) {
    day = (await openSlots({ minutes: q.minutes, crewIds: el.all, rules, onlyDate: input.date }))[0];
    slot = day?.slots.find((s) => s.time === input.time);
  }
  if (!slot) return { ok: false as const, error: 'Sorry, that time was just taken. Please pick another.', taken: true };

  const startsAt = fromLocal(input.date, input.time);
  const crewId = await pickCrew(slot.crews, client, input.date);
  const isNew = !client;
  const mode: ExistingMode = isNew ? 'approve' : rules.existingMode;

  const [b] = await sql`insert into bookings ${sql({
    status: 'pending', client_id: client?.id ?? null, is_new_client: isNew,
    name, phone, email, address,
    service: input.service, size: (input.existing && sizeFromClient(client)) || input.size, clean_type: q.cleanType, frequency: q.frequency,
    addons: sql.json((input.addons ?? {}) as any) as any, addons_text: q.addonsText || null,
    notes: clean(input.notes, 1000), payment_pref: clean(input.payment_pref, 40),
    price: q.price, duration_min: q.minutes, starts_at: startsAt, crew_id: crewId,
  })} returning id`;

  const when = fmtDateTime(startsAt);
  const summary = `${client && client.name !== name ? `${client.name} (booked as ${name})` : name}${isNew ? ' (new client)' : ''}: ${q.serviceLabel}, ${q.sizeLabel}, ${when}, $${q.price}`;

  if (mode === 'approve') {
    await pushBooking(b.id);
    await notifyAdmin({ kind: 'booking', message: `New online booking to approve. ${summary}. Open Home to approve it.` });
    await sendText(phone,
      `Hi ${name.split(' ')[0]}, thanks for booking with ATX Cleaning Co! We got your request for ${when} ($${q.price}). We'll text you to confirm shortly.`,
      `${name} (client)`);
    return { ok: true as const, status: 'pending' as const, when, price: q.price };
  }

  const jobId = await createJobFromBooking(b.id, { crewId, schedule: mode === 'schedule' });
  await sql`update bookings set status = ${mode === 'schedule' ? 'auto_scheduled' : 'auto_sent'}, decided_at = now() where id = ${b.id}`;
  await notifyAdmin({
    kind: 'booking', jobId,
    message: mode === 'schedule'
      ? `Online booking from a regular, put straight on the calendar. ${summary}.`
      : `Online booking from a regular, sent to their crew to accept. ${summary}.`,
  });
  if (mode !== 'schedule') {
    await sendText(phone,
      `Hi ${name.split(' ')[0]}, thanks for booking with ATX Cleaning Co! We got your request for ${when} ($${q.price}) and we'll text you once your crew confirms.`,
      `${name} (client)`);
  }
  return { ok: true as const, status: mode === 'schedule' ? ('confirmed' as const) : ('pending' as const), when, price: q.price };
}

/** Regular crew if they're free, otherwise whoever has the lightest day. */
async function pickCrew(free: number[], client: any | null, date: string) {
  if (client?.assigned_crew_id && free.includes(client.assigned_crew_id)) return client.assigned_crew_id as number;
  if (free.length === 1) return free[0];
  const counts = await sql`select coalesce(crew_id, offered_to_crew_id) as crew_id, count(*)::int as n from jobs
    where status not in ('cancelled') and starts_at >= ${fromLocal(date, '00:00')} and starts_at < ${fromLocal(addDaysKey(date, 1), '00:00')}
    group by 1`;
  const n = new Map(counts.map((c) => [c.crew_id, c.n]));
  return [...free].sort((a, b) => (n.get(a) || 0) - (n.get(b) || 0) || a - b)[0];
}

/** Make sure the booking has a client record (new clients get one when you approve). */
async function ensureClient(b: any, crewId: number | null, makeRegular: boolean) {
  if (b.client_id) {
    if (makeRegular && crewId) {
      const r = await sql`update clients set assigned_crew_id = ${crewId}, updated_at = now()
        where id = ${b.client_id} and assigned_crew_id is null returning id`;
      if (r.length) await pushClient(b.client_id);
    }
    return b.client_id as number;
  }
  const size = SIZES.find((s) => s.key === b.size);
  const [c] = await sql`insert into clients ${sql({
    name: b.name, phone: b.phone, email: b.email, address: b.address,
    bedrooms: size?.bedrooms ?? null, bathrooms: size?.bathrooms ?? null, sqft: size?.sqft ?? null,
    payment_pref: b.payment_pref, notes: b.notes, status: 'Active', tag: 'Online booking',
    assigned_crew_id: makeRegular ? crewId : null,
  })} returning id`;
  await sql`update bookings set client_id = ${c.id} where id = ${b.id}`;
  await pushClient(c.id);
  return c.id as number;
}

async function createJobFromBooking(bookingId: number, o: {
  crewId: number | null; schedule: boolean; price?: number | null; durationMin?: number | null;
  payMin?: number | null; payMax?: number | null; makeRegular?: boolean;
}) {
  const b = (await sql`select * from bookings where id = ${bookingId}`)[0];
  const rules = await getRules();
  const clientId = await ensureClient(b, o.crewId, o.makeRegular ?? true);
  const price = o.price ?? (b.price != null ? Number(b.price) : null);
  const autoPay = rules.crewPayPct && price != null ? Math.round((price * rules.crewPayPct) / 100) : null;
  const payMin = o.payMin ?? autoPay;
  const payMax = o.payMax ?? payMin;
  const notes = [b.addons_text && `Add-ons: ${b.addons_text}`, b.frequency && b.frequency !== 'once' && `Wants ${b.frequency} cleanings`, b.notes]
    .filter(Boolean).join('\n') || null;
  const [j] = await sql`insert into jobs ${sql({
    client_id: clientId, source: 'online', booking_id: bookingId, notion_id: b.notion_id ?? null,
    status: o.schedule ? 'scheduled' : 'requested',
    crew_id: o.schedule ? o.crewId : null,
    offered_to_crew_id: o.crewId,
    starts_at: b.starts_at, duration_min: o.durationMin ?? b.duration_min,
    clean_type: b.clean_type, address: b.address, addons: notes, price,
    pay_min: payMin, pay_max: payMax, cleaner_pay: o.schedule && payMin != null && payMin === payMax ? payMin : null,
  })} returning id`;
  await sql`update bookings set job_id = ${j.id} where id = ${bookingId}`;

  if (o.schedule) {
    await Promise.all([pushJob(j.id), syncJobCalendar(j.id)]);
    const job = await getJob(j.id);
    if (o.crewId) {
      await textCrew(o.crewId, {
        en: `ATX Cleaning: new job on your calendar, ${job.client_name} on ${fmtDateTime(job.starts_at)}. Details are in the app.`,
        es: `ATX Cleaning: nuevo trabajo en tu calendario, ${job.client_name} el ${fmtDateTime(job.starts_at, 'es')}. Los detalles están en la app.`,
      });
    }
    await confirmToClient(j.id);
  } else {
    await pushJob(j.id);
    await announceRequest(j.id);
  }
  return j.id as number;
}

/** Text an online-booking client that their clean is locked in (once). */
export async function confirmToClient(jobId: number) {
  const j = await getJob(jobId);
  if (!j?.booking_id || !j.starts_at) return;
  const r = await sql`update bookings set client_confirmed_at = now() where id = ${j.booking_id} and client_confirmed_at is null returning name, phone`;
  if (!r.length) return;
  const first = (r[0].name || '').split(' ')[0] || 'there';
  await sendText(r[0].phone,
    `Hi ${first}, you're confirmed with ATX Cleaning Co for ${fmtDateTime(j.starts_at)}${j.price != null ? ` ($${Number(j.price)})` : ''}. We'll text a reminder the day before. Reply here with any questions!`,
    `${r[0].name} (client)`);
}

// ---------- your decisions ----------
export async function approveBooking(id: number, o: {
  crewId: number | null; schedule: boolean; price: number | null; durationMin: number | null;
  payMin: number | null; payMax: number | null; makeRegular: boolean; linkClientId: number | null;
}) {
  const b = (await sql`select * from bookings where id = ${id}`)[0];
  if (!b || b.status !== 'pending') return null;
  if (o.linkClientId) await sql`update bookings set client_id = ${o.linkClientId}, is_new_client = false where id = ${id}`;
  // Claim it first so a double-click can't make two jobs.
  const claimed = await sql`update bookings set status = 'approved', decided_at = now(), crew_id = ${o.crewId}
    where id = ${id} and status = 'pending' returning id`;
  if (!claimed.length) return null;
  const jobId = await createJobFromBooking(id, o);
  await sql`insert into activity (kind, message, job_id, crew_id, seen) values ('booking',
    ${`You approved ${b.name}'s online booking for ${fmtDateTime(b.starts_at)}`}, ${jobId}, ${o.crewId}, true)`;
  return jobId;
}

export async function declineBooking(id: number, reason: string | null, textClient: boolean) {
  const [b] = await sql`update bookings set status = 'declined', decided_at = now(), decline_reason = ${reason}
    where id = ${id} and status = 'pending' returning *`;
  if (!b) return;
  await pushBooking(id);
  if (textClient) {
    await sendText(b.phone,
      `Hi ${b.name.split(' ')[0]}, this is ATX Cleaning Co. Unfortunately we can't take your booking for ${fmtDateTime(b.starts_at)}.${reason ? ` ${reason}` : ''} Reply here and we'll help find another option.`,
      `${b.name} (client)`);
  }
  await sql`insert into activity (kind, message, seen) values ('booking', ${`You declined ${b.name}'s online booking for ${fmtDateTime(b.starts_at)}`}, true)`;
}
