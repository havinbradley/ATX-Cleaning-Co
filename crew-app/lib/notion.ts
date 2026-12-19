import 'server-only';
import { sql, getSetting, setSetting, ensureSchema } from './db';
import { toLocal, fromLocal } from './time';

/**
 * Two-way sync with your Notion Clients and Cleanings databases.
 *
 * App -> Notion: every change in the app is written to Notion right away (pushClient / pushJob).
 *   If Notion is down, the row is marked "dirty" and retried on the next sync.
 * Notion -> App: syncFromNotion() runs every 5 minutes (and from the "Sync now" button).
 *   It reads pages edited since the last run and copies any field that differs into the app.
 *   Rows with an unsent app change are skipped until that change reaches Notion, so the
 *   newest edit wins either way.
 */

const NOTION_VERSION = '2022-06-28';
export const CLEANINGS_DB = process.env.NOTION_CLEANINGS_DB || '119f79c48a244879b981827fd85b689c';
export const CLIENTS_DB = process.env.NOTION_CLIENTS_DB || '222062ca0df044389bbd9c7b8d343644';
const CREW_PROP = 'Crew'; // added to Clients by ensureNotionSchema()

export function notionEnabled() {
  return !!process.env.NOTION_TOKEN;
}

async function n(path: string, init: RequestInit = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`${process.env.NOTION_API_BASE || 'https://api.notion.com/v1'}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${process.env.NOTION_TOKEN}`,
        'Notion-Version': NOTION_VERSION,
        'Content-Type': 'application/json',
      },
    });
    if (r.status === 429) {
      await new Promise((res) => setTimeout(res, 1000 * (attempt + 1)));
      continue;
    }
    if (!r.ok) throw new Error(`Notion ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return r.json();
  }
  throw new Error('Notion rate limit');
}

// ---------- property helpers ----------
const plain = (rich: any[] | undefined) => (rich || []).map((t: any) => t.plain_text).join('');
const rt = (s: string | null | undefined) => ({ rich_text: s ? [{ text: { content: String(s).slice(0, 2000) } }] : [] });
const sel = (s: string | null | undefined) => ({ select: s ? { name: s } : null });
const num = (v: any) => ({ number: v === null || v === undefined || v === '' ? null : Number(v) });

function read(props: any, name: string): any {
  const p = props?.[name];
  if (!p) return null;
  switch (p.type) {
    case 'title': return plain(p.title);
    case 'rich_text': return plain(p.rich_text);
    case 'number': return p.number;
    case 'select': return p.select?.name ?? null;
    case 'phone_number': return p.phone_number;
    case 'email': return p.email;
    case 'checkbox': return p.checkbox;
    case 'date': return p.date;
    case 'relation': return (p.relation || []).map((x: any) => x.id.replace(/-/g, ''));
    default: return null;
  }
}

const normId = (id: string) => id.replace(/-/g, '');
const same = (a: any, b: any) => {
  if ((a === null || a === undefined || a === '') && (b === null || b === undefined || b === '')) return true;
  if (typeof a === 'number' || typeof b === 'number' || (a !== null && !isNaN(Number(a)) && b !== null && !isNaN(Number(b)) && a !== '' && b !== ''))
    return Number(a) === Number(b);
  if (a instanceof Date || b instanceof Date) return new Date(a).getTime() === new Date(b).getTime();
  return String(a) === String(b);
};

// ---------- status mapping ----------
const toNotionStatus: Record<string, string> = {
  requested: 'Pending', suggested: 'Pending', scheduled: 'Scheduled', in_progress: 'Scheduled',
  completed: 'Completed', cancelled: 'Cancelled',
};
function fromNotionStatus(s: string | null, local: string | null): string {
  if (s === 'Completed') return 'completed';
  if (s === 'Cancelled') return 'cancelled';
  if (s === 'Scheduled') return local === 'in_progress' ? 'in_progress' : 'scheduled';
  // Pending (or blank)
  return local === 'suggested' ? 'suggested' : 'requested';
}

// ---------- schema ----------
export async function ensureNotionSchema() {
  const db = await n(`/databases/${CLIENTS_DB}`);
  if (!db.properties?.[CREW_PROP]) {
    const crews = await sql`select coalesce(notion_name, name) as n from crews where active`;
    await n(`/databases/${CLIENTS_DB}`, {
      method: 'PATCH',
      body: JSON.stringify({ properties: { [CREW_PROP]: { select: { options: crews.map((c) => ({ name: c.n })) } } } }),
    });
  }
}

// ---------- push: app -> Notion ----------
function clientProps(c: any, crewName: string | null) {
  return {
    Name: { title: [{ text: { content: c.name } }] },
    Phone: { phone_number: c.phone || null },
    Email: { email: c.email || null },
    Address: rt(c.address),
    Bedrooms: num(c.bedrooms),
    Bathrooms: num(c.bathrooms),
    'Sq Ft': num(c.sqft),
    'Payment Preference': sel(c.payment_pref),
    'Client Notes': rt(c.notes),
    Status: sel(c.status),
    Tag: sel(c.tag),
    [CREW_PROP]: sel(crewName),
  };
}

export async function pushClient(clientId: number) {
  if (!notionEnabled()) return;
  const c = (await sql`select c.*, coalesce(cr.notion_name, cr.name) as crew_name from clients c
    left join crews cr on cr.id = c.assigned_crew_id where c.id = ${clientId}`)[0];
  if (!c) return;
  try {
    const props = clientProps(c, c.crew_name);
    const page = c.notion_id
      ? await n(`/pages/${c.notion_id}`, { method: 'PATCH', body: JSON.stringify({ properties: props }) })
      : await n(`/pages`, { method: 'POST', body: JSON.stringify({ parent: { database_id: CLIENTS_DB }, properties: props }) });
    await sql`update clients set notion_id = ${normId(page.id)}, notion_edited_at = ${page.last_edited_time}, notion_dirty = false where id = ${clientId}`;
  } catch (e) {
    await sql`update clients set notion_dirty = true where id = ${clientId}`;
    console.error('pushClient', e);
  }
}

function jobLabel(j: any) {
  const first = (j.client_name || 'Clean').split(' ')[0];
  if (!j.starts_at) return first;
  const { date } = toLocal(j.starts_at);
  const [, m, d] = date.split('-').map(Number);
  return `${first} ${m}/${d}`;
}

export async function pushJob(jobId: number) {
  if (!notionEnabled()) return;
  const j = (await sql`select j.*, c.name as client_name, c.notion_id as client_notion_id,
      coalesce(cr.notion_name, cr.name) as crew_name
    from jobs j left join clients c on c.id = j.client_id
    left join crews cr on cr.id = coalesce(j.crew_id, j.offered_to_crew_id)
    where j.id = ${jobId}`)[0];
  if (!j) return;
  try {
    const props: any = {
      Status: sel(toNotionStatus[j.status]),
      Cleaner: sel(j.crew_name),
      Hours: num(j.hours),
      'Charged to Client': num(j.price),
      'Total Paid to Cleaners': num(j.cleaner_pay),
      Notes: rt(j.addons),
      'Property Address': rt(j.address),
    };
    if (j.clean_type) props['Clean Type'] = sel(j.clean_type);
    if (j.client_notion_id) props.Client = { relation: [{ id: j.client_notion_id }] };
    if (j.starts_at) {
      const end = new Date(new Date(j.starts_at).getTime() + j.duration_min * 60000);
      props.Date = { date: { start: new Date(j.starts_at).toISOString(), end: end.toISOString() } };
    }
    let page;
    if (j.notion_id) {
      // An approved online booking takes over its "Online request" page, so give it the normal label.
      if (j.source === 'online') props.Label = { title: [{ text: { content: jobLabel(j) } }] };
      page = await n(`/pages/${j.notion_id}`, { method: 'PATCH', body: JSON.stringify({ properties: props }) });
    } else {
      props.Label = { title: [{ text: { content: jobLabel(j) } }] };
      props['Booking Source'] = sel('Phone');
      page = await n(`/pages`, { method: 'POST', body: JSON.stringify({ parent: { database_id: CLEANINGS_DB }, properties: props }) });
    }
    await sql`update jobs set notion_id = ${normId(page.id)}, notion_edited_at = ${page.last_edited_time}, notion_dirty = false where id = ${jobId}`;
  } catch (e) {
    await sql`update jobs set notion_dirty = true where id = ${jobId}`;
    console.error('pushJob', e);
  }
}

/**
 * An online booking waiting for your approval shows in Cleanings as Pending.
 * When you approve it, the job takes over the same Notion page; when you decline it, it becomes Cancelled.
 */
export async function pushBooking(bookingId: number) {
  if (!notionEnabled()) return;
  const b = (await sql`select b.*, c.notion_id as client_notion_id, coalesce(cr.notion_name, cr.name) as crew_name
    from bookings b left join clients c on c.id = b.client_id left join crews cr on cr.id = b.crew_id
    where b.id = ${bookingId}`)[0];
  if (!b || b.job_id) return;
  try {
    const props: any = {
      Status: sel(b.status === 'declined' ? 'Cancelled' : 'Pending'),
      'Charged to Client': num(b.price),
      'Property Address': rt(b.address),
      Notes: rt([
        `Online booking${b.is_new_client ? ' (new client)' : ''}, waiting for approval in the app`,
        `${b.name} · ${b.phone}${b.email ? ` · ${b.email}` : ''}`,
        b.addons_text && `Add-ons: ${b.addons_text}`,
        b.frequency && b.frequency !== 'once' && `Wants ${b.frequency} cleanings`,
        b.notes,
        b.status === 'declined' && `Declined${b.decline_reason ? `: ${b.decline_reason}` : ''}`,
      ].filter(Boolean).join('\n')),
    };
    if (b.crew_name) props.Cleaner = sel(b.crew_name);
    if (b.clean_type) props['Clean Type'] = sel(b.clean_type);
    if (b.client_notion_id) props.Client = { relation: [{ id: b.client_notion_id }] };
    const end = new Date(new Date(b.starts_at).getTime() + b.duration_min * 60000);
    props.Date = { date: { start: new Date(b.starts_at).toISOString(), end: end.toISOString() } };
    let page;
    if (b.notion_id) {
      page = await n(`/pages/${b.notion_id}`, { method: 'PATCH', body: JSON.stringify({ properties: props }) });
    } else {
      props.Label = { title: [{ text: { content: `Online request: ${b.name}` } }] };
      props['Booking Source'] = sel('Website');
      page = await n(`/pages`, { method: 'POST', body: JSON.stringify({ parent: { database_id: CLEANINGS_DB }, properties: props }) });
    }
    await sql`update bookings set notion_id = ${normId(page.id)} where id = ${bookingId}`;
  } catch (e) {
    console.error('pushBooking', e);
  }
}

// ---------- pull: Notion -> app ----------
async function queryAll(dbId: string, since: string | null) {
  const out: any[] = [];
  let cursor: string | undefined;
  do {
    const body: any = { page_size: 100, start_cursor: cursor };
    if (since) body.filter = { timestamp: 'last_edited_time', last_edited_time: { on_or_after: since } };
    const r = await n(`/databases/${dbId}/query`, { method: 'POST', body: JSON.stringify(body) });
    out.push(...r.results);
    cursor = r.has_more ? r.next_cursor : undefined;
  } while (cursor);
  return out;
}

async function crewByName(name: string | null) {
  if (!name) return null;
  const r = await sql`select id from crews where lower(coalesce(notion_name, name)) = lower(${name}) or lower(name) = lower(${name}) limit 1`;
  return r[0]?.id ?? null;
}

export type SyncResult = { clients: number; jobs: number; newRequests: number[]; pushed: number; error?: string };

export async function syncFromNotion(): Promise<SyncResult> {
  await ensureSchema();
  const res: SyncResult = { clients: 0, jobs: 0, newRequests: [], pushed: 0 };
  if (!notionEnabled()) return { ...res, error: 'Notion not connected' };

  // 1) Retry anything that failed to reach Notion earlier.
  for (const c of await sql`select id from clients where notion_dirty or notion_id is null`) { await pushClient(c.id); res.pushed++; }
  for (const j of await sql`select id from jobs where notion_dirty or notion_id is null`) { await pushJob(j.id); res.pushed++; }

  await ensureNotionSchema().catch((e) => console.error('ensureNotionSchema', e));

  const cursor = await getSetting<string>('notion_cursor');
  const firstRun = !cursor;
  // Notion rounds edit times to the minute, so look back a little.
  const since = cursor ? new Date(new Date(cursor).getTime() - 5 * 60000).toISOString() : null;
  const startedAt = new Date().toISOString();

  // 2) Clients
  for (const p of await queryAll(CLIENTS_DB, since)) {
    const pr = p.properties;
    const id = normId(p.id);
    const f = {
      name: read(pr, 'Name') || 'Unnamed',
      phone: read(pr, 'Phone') || null,
      email: read(pr, 'Email') || null,
      address: read(pr, 'Address') || null,
      bedrooms: read(pr, 'Bedrooms'),
      bathrooms: read(pr, 'Bathrooms'),
      sqft: read(pr, 'Sq Ft'),
      payment_pref: read(pr, 'Payment Preference'),
      notes: read(pr, 'Client Notes') || null,
      status: read(pr, 'Status'),
      tag: read(pr, 'Tag'),
      assigned_crew_id: await crewByName(read(pr, CREW_PROP) ?? null),
    };
    const local = (await sql`select * from clients where notion_id = ${id}`)[0];
    if (local?.notion_dirty) continue;
    if (local && Object.entries(f).every(([k, v]) => same(local[k], v))) continue;
    if (local) {
      await sql`update clients set ${sql(f)}, notion_edited_at = ${p.last_edited_time}, updated_at = now() where id = ${local.id}`;
    } else {
      await sql`insert into clients ${sql({ ...f, notion_id: id, notion_edited_at: p.last_edited_time })}`;
    }
    res.clients++;
  }

  // 3) Cleanings
  for (const p of await queryAll(CLEANINGS_DB, since)) {
    const pr = p.properties;
    const id = normId(p.id);
    const local = (await sql`select * from jobs where notion_id = ${id}`)[0];
    if (local?.notion_dirty) continue;
    // Pending/declined online bookings live in the app until approved, so don't import them as jobs.
    if (!local && (await sql`select 1 from bookings where notion_id = ${id}`).length) continue;

    const date = read(pr, 'Date');
    let starts_at: Date | null = null;
    let duration_min = local?.duration_min ?? 180;
    if (date?.start) {
      starts_at = date.start.length <= 10 ? fromLocal(date.start, '09:00') : new Date(date.start);
      if (date.end && date.end.length > 10) duration_min = Math.max(30, Math.round((new Date(date.end).getTime() - starts_at.getTime()) / 60000));
      else if (read(pr, 'Hours')) duration_min = Math.round(Number(read(pr, 'Hours')) * 60);
    }
    const clientNotion = (read(pr, 'Client') || [])[0];
    const client = clientNotion ? (await sql`select id, assigned_crew_id, address from clients where notion_id = ${clientNotion}`)[0] : null;
    const crew_id = await crewByName(read(pr, 'Cleaner'));
    const status = fromNotionStatus(read(pr, 'Status'), local?.status ?? null);
    const f: any = {
      client_id: client?.id ?? null,
      crew_id,
      status,
      starts_at,
      duration_min,
      clean_type: read(pr, 'Clean Type'),
      address: read(pr, 'Property Address') || client?.address || null,
      addons: read(pr, 'Notes') || null,
      price: read(pr, 'Charged to Client'),
      cleaner_pay: read(pr, 'Total Paid to Cleaners'),
      hours: read(pr, 'Hours'),
    };
    // While a job is still a request, Notion's "Cleaner" means which crew it's offered to.
    if (status === 'requested' || status === 'suggested') {
      f.offered_to_crew_id = crew_id ?? (local ? local.offered_to_crew_id : client?.assigned_crew_id ?? null);
      f.crew_id = null;
    }
    if (local && Object.entries(f).every(([k, v]) => same(local[k], v))) continue;

    if (local) {
      await sql`update jobs set ${sql(f)}, notion_edited_at = ${p.last_edited_time}, updated_at = now() where id = ${local.id}`;
      res.jobs++;
    } else {
      // A new Pending clean added in Notion becomes a request for its crew (or the client's regular crew, or everyone).
      const [row] = await sql`insert into jobs ${sql({ ...f, notion_id: id, notion_edited_at: p.last_edited_time })} returning id`;
      res.jobs++;
      if (!firstRun && status === 'requested' && starts_at && starts_at > new Date()) res.newRequests.push(row.id);
    }
  }

  await setSetting('notion_cursor', startedAt);
  await setSetting('notion_last_sync', { at: startedAt, ...res });
  return res;
}
