import 'server-only';
import { sql } from './db';
import { pushJob } from './notion';
import { notifyAdmin, textCrew } from './notify';
import { sendText } from './sms';
import { googleEnabled, upsertEvent, deleteEvent, listOutsideEvents } from './gcal';
import { fmtDateTime, fmtDuration, occurrences, Repeat } from './time';
import { confirmToClient } from './booking';

export async function getJob(id: number) {
  return (await sql`select j.*, c.name as client_name, c.phone as client_phone, c.payment_pref,
      c.bedrooms, c.bathrooms, c.sqft, c.notes as client_notes,
      cr.name as crew_name, cr.color as crew_color, oc.name as offered_name
    from jobs j
    left join clients c on c.id = j.client_id
    left join crews cr on cr.id = j.crew_id
    left join crews oc on oc.id = j.offered_to_crew_id
    where j.id = ${id}`)[0];
}

export function homeSize(j: any) {
  const parts = [];
  if (j.bedrooms) parts.push(`${Number(j.bedrooms)} bd`);
  if (j.bathrooms) parts.push(`${Number(j.bathrooms)} ba`);
  if (j.sqft) parts.push(`${Number(j.sqft).toLocaleString()} sq ft`);
  return parts.join(' · ');
}

export function payText(j: any) {
  const a = j.pay_min != null ? Number(j.pay_min) : null;
  const b = j.pay_max != null ? Number(j.pay_max) : null;
  if (j.cleaner_pay != null) return `$${Number(j.cleaner_pay)}`;
  if (a != null && b != null && a !== b) return `$${a}–$${b}`;
  if (a != null || b != null) return `$${a ?? b}`;
  return '';
}

/** Keep the crew's Google Calendar in step with a job. Never blocks the app if Google is down. */
export async function syncJobCalendar(jobId: number) {
  if (!googleEnabled()) return;
  const j = await getJob(jobId);
  if (!j) return;
  try {
    const crew = j.crew_id ? (await sql`select google_calendar_id from crews where id = ${j.crew_id}`)[0] : null;
    const onCal = ['scheduled', 'in_progress', 'completed'].includes(j.status) && crew?.google_calendar_id && j.starts_at;
    // Moved to another crew, or no longer on the calendar: remove the old event.
    if (j.google_event_id && (!onCal || j.google_calendar_id !== crew?.google_calendar_id)) {
      await deleteEvent(j.google_calendar_id, j.google_event_id);
      await sql`update jobs set google_event_id = null, google_calendar_id = null where id = ${jobId}`;
      j.google_event_id = null;
    }
    if (onCal) {
      const evId = await upsertEvent(crew.google_calendar_id, j.google_event_id, {
        summary: `${j.status === 'completed' ? '✓ ' : ''}${j.client_name || 'Clean'}${j.clean_type ? ` · ${j.clean_type}` : ''}`,
        location: j.address || undefined,
        description: [homeSize(j), j.addons && `Notes: ${j.addons}`, payText(j) && `Pay: ${payText(j)}`].filter(Boolean).join('\n'),
        start: new Date(j.starts_at),
        durationMin: j.duration_min,
        atxRef: `job:${j.id}`,
      });
      await sql`update jobs set google_event_id = ${evId}, google_calendar_id = ${crew.google_calendar_id} where id = ${jobId}`;
    }
  } catch (e: any) {
    await sql`insert into activity (kind, message, job_id) values ('error', ${`Google Calendar sync failed: ${e.message}`}, ${jobId})`;
  }
}

async function afterChange(jobId: number) {
  await Promise.all([pushJob(jobId), syncJobCalendar(jobId)]);
}

// ---------- admin actions ----------
export async function createRequest(input: {
  client_id: number | null; offered_to_crew_id: number | null; starts_at: Date; duration_min: number;
  clean_type: string | null; address: string | null; addons: string | null; price: number | null;
  pay_min: number | null; pay_max: number | null;
}) {
  const [row] = await sql`insert into jobs ${sql({ ...input, status: 'requested' })} returning id`;
  await pushJob(row.id);
  await announceRequest(row.id);
  return row.id as number;
}

/** Text the crew(s) a request is offered to. */
export async function announceRequest(jobId: number) {
  const j = await getJob(jobId);
  if (!j) return;
  const crews = j.offered_to_crew_id
    ? [j.offered_to_crew_id]
    : (await sql`select id from crews where active`).map((c) => c.id);
  const when = fmtDateTime(j.starts_at);
  const whenEs = fmtDateTime(j.starts_at, 'es');
  for (const c of crews) {
    await textCrew(c, {
      en: `ATX Cleaning: new job request for ${when}${payText(j) ? `, pay ${payText(j)}` : ''}. Open the app to accept or suggest a time.`,
      es: `ATX Cleaning: nueva solicitud de trabajo para ${whenEs}${payText(j) ? `, pago ${payText(j)}` : ''}. Abre la app para aceptar o sugerir otra hora.`,
    });
  }
  await sql`insert into activity (kind, message, job_id) values ('request',
    ${`Request sent to ${j.offered_name || 'all crews'}: ${j.client_name || 'client'}, ${when}`}, ${jobId})`;
}

export async function updateJob(jobId: number, f: Record<string, any>) {
  await sql`update jobs set ${sql(f)}, updated_at = now() where id = ${jobId}`;
  await afterChange(jobId);
  if (f.status === 'scheduled') await confirmToClient(jobId);
}

export async function cancelJob(jobId: number) {
  await sql`update jobs set status = 'cancelled', updated_at = now() where id = ${jobId}`;
  await afterChange(jobId);
}

/** You pick one of the times a crew suggested (after the client replies). */
export async function confirmSuggestedTime(jobId: number, suggestionId: number, slot: Date) {
  const s = (await sql`select * from job_suggestions where id = ${suggestionId} and job_id = ${jobId}`)[0];
  if (!s) throw new Error('Suggestion not found');
  await sql`update jobs set starts_at = ${slot}, crew_id = ${s.crew_id}, status = 'scheduled', updated_at = now() where id = ${jobId}`;
  await afterChange(jobId);
  const j = await getJob(jobId);
  await textCrew(s.crew_id, {
    en: `ATX Cleaning: confirmed! ${j.client_name || 'Job'} on ${fmtDateTime(slot)}. It's on your calendar.`,
    es: `ATX Cleaning: ¡confirmado! ${j.client_name || 'Trabajo'} el ${fmtDateTime(slot, 'es')}. Ya está en tu calendario.`,
  });
  await sql`insert into activity (kind, message, job_id, crew_id) values ('scheduled',
    ${`You confirmed ${j.client_name} for ${fmtDateTime(slot)} with ${j.crew_name}`}, ${jobId}, ${s.crew_id})`;
  await confirmToClient(jobId);
}

// ---------- crew actions ----------
function canSee(j: any, crewId: number) {
  return j.crew_id === crewId || ((j.status === 'requested' || j.status === 'suggested') && (!j.offered_to_crew_id || j.offered_to_crew_id === crewId));
}

export async function acceptJob(jobId: number, crewId: number) {
  // Only the first crew to accept gets it.
  const rows = await sql`update jobs set crew_id = ${crewId}, status = 'scheduled', updated_at = now(),
      cleaner_pay = case when pay_min is not null and (pay_max is null or pay_max = pay_min) then pay_min else cleaner_pay end
    where id = ${jobId} and status in ('requested','suggested')
      and (offered_to_crew_id is null or offered_to_crew_id = ${crewId})
    returning id`;
  if (!rows.length) return false;
  await afterChange(jobId);
  const j = await getJob(jobId);
  await notifyAdmin({
    kind: 'accepted', jobId, crewId,
    message: `${j.crew_name} accepted ${j.client_name || 'a job'} on ${fmtDateTime(j.starts_at)}. It's on their calendar.`,
  });
  await confirmToClient(jobId);
  return true;
}

export async function suggestTimes(jobId: number, crewId: number, slots: Date[], note: string | null) {
  const j = await getJob(jobId);
  if (!j || !canSee(j, crewId) || !['requested', 'suggested'].includes(j.status)) return false;
  const crew = (await sql`select name from crews where id = ${crewId}`)[0];
  const [s] = await sql`insert into job_suggestions (job_id, crew_id, slots, note) values (${jobId}, ${crewId}, ${slots.map((d) => d.toISOString())}::timestamptz[], ${note}) returning id`;
  await sql`update jobs set status = 'suggested', updated_at = now() where id = ${jobId}`;
  await pushJob(jobId);

  const list = slots.map((t, i) => `${i + 1}) ${fmtDateTime(t)}`).join('\n');
  let texted = false;
  if (j.client_phone) {
    const first = (j.client_name || '').split(' ')[0] || 'there';
    const r = await sendText(
      j.client_phone,
      `Hi ${first}, this is ATX Cleaning Co! We can't make ${fmtDateTime(j.starts_at)}, but we have these openings:\n${list}\nJust reply with the number that works best.`,
      `${j.client_name} (client)`,
    );
    texted = r.ok;
    await sql`update job_suggestions set texted_client = ${texted} where id = ${s.id}`;
  }
  await notifyAdmin({
    kind: 'suggested', jobId, crewId,
    message: `${crew.name} can't do ${j.client_name || 'the job'} at ${fmtDateTime(j.starts_at)} and suggested:\n${list}${
      texted ? '\nThe client was texted these times. Confirm their pick in the app.'
        : j.client_phone ? '\nThe text to the client did not go out, so send them these times yourself.'
        : '\nNo client phone on file, so reach out to them.'
    }${note ? `\nNote: ${note}` : ''}`,
  });
  return true;
}

export async function startJob(jobId: number, crewId: number) {
  const rows = await sql`update jobs set status = 'in_progress', started_at = now(), updated_at = now()
    where id = ${jobId} and crew_id = ${crewId} and status = 'scheduled' returning id`;
  if (rows.length) {
    await pushJob(jobId);
    const j = await getJob(jobId);
    await sql`insert into activity (kind, message, job_id, crew_id) values ('started', ${`${j.crew_name} started ${j.client_name || 'a job'}`}, ${jobId}, ${crewId})`;
  }
  return rows.length > 0;
}

export async function finishJob(jobId: number, crewId: number) {
  const rows = await sql`update jobs set status = 'completed', finished_at = now(),
      hours = round(extract(epoch from (now() - started_at)) / 3600.0, 2), updated_at = now()
    where id = ${jobId} and crew_id = ${crewId} and status = 'in_progress' returning id`;
  if (!rows.length) return false;
  await afterChange(jobId);
  const j = await getJob(jobId);
  const mins = Math.round(Number(j.hours) * 60);
  await notifyAdmin({
    kind: 'completed', jobId, crewId,
    message: `${j.crew_name} finished ${j.client_name || 'a job'} in ${fmtDuration(mins)}. ` +
      `Price: ${j.price != null ? `$${Number(j.price)}` : 'not set'}. ` +
      `Pays by: ${j.payment_pref || 'unknown'}${j.client_phone ? ` (${j.client_phone})` : ''}. Time to request payment.`,
  });
  return true;
}

// ---------- personal (non-ATX) events ----------
export async function addPersonalEvent(crewId: number, userId: number, e: {
  title: string; starts_at: Date; duration_min: number; repeat: Repeat; address: string | null; notes: string | null;
}) {
  const [row] = await sql`insert into personal_events ${sql({ ...e, crew_id: crewId, created_by: userId })} returning id`;
  if (googleEnabled()) {
    const crew = (await sql`select google_calendar_id from crews where id = ${crewId}`)[0];
    if (crew?.google_calendar_id) {
      try {
        const id = await upsertEvent(crew.google_calendar_id, null, {
          summary: `Busy: ${e.title}`, location: e.address || undefined, description: e.notes || undefined,
          start: e.starts_at, durationMin: e.duration_min, repeat: e.repeat, atxRef: `personal:${row.id}`,
        });
        await sql`update personal_events set google_event_id = ${id}, google_calendar_id = ${crew.google_calendar_id} where id = ${row.id}`;
      } catch (err: any) {
        await sql`insert into activity (kind, message, crew_id) values ('error', ${`Google Calendar sync failed: ${err.message}`}, ${crewId})`;
      }
    }
  }
  return row.id;
}

export async function deletePersonalEvent(id: number, crewId: number) {
  const [e] = await sql`delete from personal_events where id = ${id} and crew_id = ${crewId} returning *`;
  if (e?.google_event_id) await deleteEvent(e.google_calendar_id, e.google_event_id).catch(() => {});
}

// ---------- calendar ----------
export type CalItem = {
  key: string; kind: 'job' | 'request' | 'personal' | 'google';
  title: string; start: Date; end: Date; crewId: number | null; crewName?: string; color?: string;
  jobId?: number; personalId?: number; status?: string; address?: string | null; repeat?: Repeat;
};

export async function calendarItems(crewIds: number[], from: Date, to: Date, opts: { includeRequests?: boolean } = {}) {
  const items: CalItem[] = [];
  if (!crewIds.length) return items;
  const crews = await sql`select * from crews where id = any(${crewIds})`;
  const crewMap = new Map(crews.map((c) => [c.id, c]));

  const jobs = await sql`select j.*, c.name as client_name from jobs j left join clients c on c.id = j.client_id
    where j.crew_id = any(${crewIds}) and j.status in ('scheduled','in_progress','completed')
      and j.starts_at >= ${from} and j.starts_at < ${to}`;
  for (const j of jobs) {
    const c = crewMap.get(j.crew_id);
    items.push({
      key: `job${j.id}`, kind: 'job', jobId: j.id, status: j.status,
      title: `${j.client_name || 'Clean'}${j.clean_type ? ` · ${j.clean_type}` : ''}`,
      start: new Date(j.starts_at), end: new Date(new Date(j.starts_at).getTime() + j.duration_min * 60000),
      crewId: j.crew_id, crewName: c?.name, color: c?.color, address: j.address,
    });
  }

  if (opts.includeRequests) {
    const reqs = await sql`select j.*, c.name as client_name from jobs j left join clients c on c.id = j.client_id
      where j.status in ('requested','suggested') and j.starts_at >= ${from} and j.starts_at < ${to}`;
    for (const j of reqs) {
      items.push({
        key: `req${j.id}`, kind: 'request', jobId: j.id, status: j.status,
        title: `${j.client_name || 'Request'} (${j.status === 'suggested' ? 'new times suggested' : 'pending'})`,
        start: new Date(j.starts_at), end: new Date(new Date(j.starts_at).getTime() + j.duration_min * 60000),
        crewId: j.offered_to_crew_id, address: j.address,
      });
    }
  }

  const personal = await sql`select * from personal_events where crew_id = any(${crewIds})`;
  for (const p of personal) {
    const c = crewMap.get(p.crew_id);
    for (const s of occurrences(new Date(p.starts_at), p.repeat, from, to)) {
      items.push({
        key: `p${p.id}-${s.getTime()}`, kind: 'personal', personalId: p.id, repeat: p.repeat,
        title: p.title, start: s, end: new Date(s.getTime() + p.duration_min * 60000),
        crewId: p.crew_id, crewName: c?.name, color: c?.color, address: p.address,
      });
    }
  }

  if (googleEnabled()) {
    for (const c of crews) {
      if (!c.google_calendar_id) continue;
      try {
        for (const e of await listOutsideEvents(c.google_calendar_id, from, to)) {
          items.push({ key: `g${e.id}`, kind: 'google', title: e.title, start: e.start, end: e.end, crewId: c.id, crewName: c.name, color: c.color });
        }
      } catch (err) {
        console.error('google list', err);
      }
    }
  }

  return items.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Anything already on a crew's calendar that overlaps the given window. */
export async function conflicts(crewId: number, start: Date, durationMin: number, ignoreJobId?: number) {
  const end = new Date(start.getTime() + durationMin * 60000);
  const dayFrom = new Date(start.getTime() - 12 * 3600000);
  const dayTo = new Date(end.getTime() + 12 * 3600000);
  const items = await calendarItems([crewId], dayFrom, dayTo);
  return items.filter((i) => i.jobId !== ignoreJobId && i.start < end && i.end > start);
}
