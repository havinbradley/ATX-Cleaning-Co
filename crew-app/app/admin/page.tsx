import Link from 'next/link';
import { sql } from '@/lib/db';
import { fmtDateTime, fmtTime, fmtDuration, fromLocal, todayKey, addDaysKey } from '@/lib/time';
import { markActivitySeen } from '../actions/admin';
import { payText } from '@/lib/jobs';

export const dynamic = 'force-dynamic';

const KIND_PILL: Record<string, string> = {
  booking: 'amber', accepted: 'green', completed: 'green', scheduled: 'green', suggested: 'amber', request: 'gray', started: 'gray', error: 'red', text: 'gray',
};

export default async function AdminHome({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const bookings = await sql`select b.*, cr.name as crew_name from bookings b left join crews cr on cr.id = b.crew_id
    where b.status = 'pending' order by b.starts_at`;
  const suggested = await sql`select j.*, c.name as client_name, c.phone as client_phone, s.slots, s.id as sid, cr.name as by_crew
    from jobs j left join clients c on c.id = j.client_id
    join lateral (select * from job_suggestions where job_id = j.id order by created_at desc limit 1) s on true
    left join crews cr on cr.id = s.crew_id
    where j.status = 'suggested' order by j.starts_at`;
  const pending = await sql`select j.*, c.name as client_name, oc.name as offered_name
    from jobs j left join clients c on c.id = j.client_id left join crews oc on oc.id = j.offered_to_crew_id
    where j.status = 'requested' order by j.starts_at`;
  const today = todayKey();
  const todayJobs = await sql`select j.*, c.name as client_name, cr.name as crew_name, cr.color
    from jobs j left join clients c on c.id = j.client_id left join crews cr on cr.id = j.crew_id
    where j.status in ('scheduled','in_progress','completed')
      and j.starts_at >= ${fromLocal(today, '00:00')} and j.starts_at < ${fromLocal(addDaysKey(today, 1), '00:00')}
    order by j.starts_at`;
  const activity = await sql`select * from activity order by at desc limit 40`;
  const unseen = activity.filter((a) => !a.seen && a.kind !== 'text').length;

  return (
    <div>
      <div className="row between">
        <h1>Home</h1>
        <Link className="btn" href="/admin/jobs/new">+ New job request</Link>
      </div>

      {sp.declined && <div className="flash ok">Booking declined.</div>}

      {bookings.length > 0 && (
        <>
          <h2>New online bookings ({bookings.length})</h2>
          {bookings.map((b) => (
            <Link key={b.id} href={`/admin/bookings/${b.id}`} className="card link" style={{ borderLeft: '5px solid #f79009' }}>
              <div className="row between">
                <b>{b.name} · ${Number(b.price)}</b>
                <span className={`pill ${b.is_new_client ? 'amber' : 'green'}`}>{b.is_new_client ? 'New client' : 'Existing client'}</span>
              </div>
              <div className="small muted">
                {fmtDateTime(b.starts_at)} · {b.clean_type} · {fmtDuration(b.duration_min)}
                {b.crew_name && ` · open slot: ${b.crew_name}`}{b.addons_text && ` · ${b.addons_text}`}
              </div>
            </Link>
          ))}
        </>
      )}

      {suggested.length > 0 && (
        <>
          <h2>Pick a time ({suggested.length})</h2>
          {suggested.map((j) => (
            <Link key={j.id} href={`/admin/jobs/${j.id}`} className="card link">
              <div className="row between">
                <b>{j.client_name || 'Job'}</b>
                <span className="pill amber">{j.by_crew} suggested new times</span>
              </div>
              <div className="small muted">Asked for {fmtDateTime(j.starts_at)}. Offered: {j.slots.map((t: Date) => fmtDateTime(t)).join(' · ')}</div>
            </Link>
          ))}
        </>
      )}

      <div className="grid2">
        <div>
          <h2>Today</h2>
          {todayJobs.length === 0 && <p className="muted">No cleans today.</p>}
          {todayJobs.map((j) => (
            <Link key={j.id} href={`/admin/jobs/${j.id}`} className="card link" style={{ borderLeft: `5px solid ${j.color}` }}>
              <div className="row between">
                <b>{fmtTime(j.starts_at)} · {j.client_name}</b>
                <span className={`pill ${j.status === 'completed' ? 'green' : j.status === 'in_progress' ? 'amber' : ''}`}>
                  {j.status === 'in_progress' ? 'In progress' : j.status === 'completed' ? `Done in ${fmtDuration(Number(j.hours) * 60)}` : 'Scheduled'}
                </span>
              </div>
              <div className="small muted">{j.crew_name}</div>
            </Link>
          ))}
        </div>
        <div>
          <h2>Waiting on a crew ({pending.length})</h2>
          {pending.length === 0 && <p className="muted">No open requests.</p>}
          {pending.map((j) => (
            <Link key={j.id} href={`/admin/jobs/${j.id}`} className="card link">
              <div className="row between">
                <b>{j.client_name || 'Job'}</b>
                <span className="pill gray">{j.offered_name || 'All crews'}</span>
              </div>
              <div className="small muted">{fmtDateTime(j.starts_at)}{payText(j) && ` · pay ${payText(j)}`}</div>
            </Link>
          ))}
        </div>
      </div>

      <div className="row between" style={{ marginTop: '1.5rem' }}>
        <h2 style={{ margin: 0 }}>Activity</h2>
        {unseen > 0 && <form action={markActivitySeen}><button className="small secondary">Mark all read</button></form>}
      </div>
      <div style={{ marginTop: '.6rem' }}>
        {activity.length === 0 && <p className="muted">Nothing yet.</p>}
        {activity.map((a) => (
          <div key={a.id} className="card" style={{ padding: '.7rem .9rem', opacity: a.seen || a.kind === 'text' ? 0.75 : 1 }}>
            <div className="row between small">
              <span className={`pill ${KIND_PILL[a.kind] || ''}`}>{a.kind === 'text' ? 'text message' : a.kind}</span>
              <span className="muted">{fmtDateTime(a.at)}</span>
            </div>
            <div style={{ whiteSpace: 'pre-wrap', marginTop: '.3rem' }}>
              {a.job_id ? <Link href={`/admin/jobs/${a.job_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>{a.message}</Link> : a.message}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
