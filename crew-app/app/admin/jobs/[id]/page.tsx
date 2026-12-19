import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sql } from '@/lib/db';
import { getJob, homeSize, payText } from '@/lib/jobs';
import { fmtDateTime, fmtDuration, toLocal } from '@/lib/time';
import { editJob, cancelJobAction, confirmSlot, resendRequest } from '../../../actions/admin';
import StatusPill from '@/components/StatusPill';
import { CLEAN_TYPES } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export default async function JobDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const id = Number((await params).id);
  const sp = await searchParams;
  const j = await getJob(id);
  if (!j) notFound();
  const crews = await sql`select id, name from crews where active order by id`;
  const clients = await sql`select id, name from clients order by name`;
  const suggestions = await sql`select s.*, c.name as crew_name from job_suggestions s left join crews c on c.id = s.crew_id where job_id = ${id} order by created_at desc`;
  const photos = await sql`select id from photos where job_id = ${id} order by id`;
  const local = j.starts_at ? toLocal(j.starts_at) : { date: '', time: '09:00' };
  const isRequest = j.status === 'requested' || j.status === 'suggested';

  return (
    <div className="narrow" style={{ margin: '0 auto' }}>
      <p className="small"><Link href="/admin/jobs">← Jobs</Link></p>
      {sp.created && <div className="flash ok">Request sent. You’ll get a text when the crew answers.</div>}
      {sp.saved && <div className="flash ok">Saved. Notion and Google Calendar are updated.</div>}
      {sp.confirmed && <div className="flash ok">Confirmed and put on the crew’s calendar. They’ve been texted.</div>}
      {sp.approved && <div className="flash ok">Booking approved. {j.status === 'scheduled' ? 'It’s on the crew’s calendar and the client was texted a confirmation.' : 'The crew was texted. The client gets a confirmation when they accept.'}</div>}
      {sp.resent && <div className="flash ok">Request re-sent.</div>}

      <div className="row between">
        <h1 style={{ margin: 0 }}>{j.client_name || 'Job'}</h1>
        <StatusPill status={j.status} />
      </div>
      <p className="muted">
        {j.starts_at ? fmtDateTime(j.starts_at) : 'No date'} · {fmtDuration(j.duration_min)} est.
        {j.crew_name ? ` · ${j.crew_name}` : isRequest ? ` · offered to ${j.offered_name || 'all crews'}` : ''}
      </p>

      {suggestions.length > 0 && j.status === 'suggested' && (
        <div className="card" style={{ borderColor: '#fedf89', background: 'var(--amber-bg)' }}>
          <h3>{suggestions[0].crew_name} suggested other times</h3>
          <p className="small">
            {suggestions[0].texted_client ? 'The client was texted these options.' : 'The client was not texted (no phone on file, or Quo isn’t connected yet).'}{' '}
            When they reply, pick their time:
          </p>
          {suggestions[0].note && <p className="small"><b>Crew note:</b> {suggestions[0].note}</p>}
          <div className="stack">
            {suggestions[0].slots.map((t: Date, i: number) => (
              <form key={i} action={confirmSlot} className="row between">
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="suggestion_id" value={suggestions[0].id} />
                <input type="hidden" name="slot" value={new Date(t).toISOString()} />
                <span><b>{i + 1})</b> {fmtDateTime(t)}</span>
                <button className="small">Client picked this</button>
              </form>
            ))}
          </div>
        </div>
      )}

      <div className="card detail">
        <dl style={{ margin: 0 }}>
          {j.booking_id && <><dt>Source</dt><dd><Link href={`/admin/bookings/${j.booking_id}`}>Online booking →</Link></dd></>}
          <dt>Home</dt><dd>{homeSize(j) || '—'}</dd>
          <dt>Address</dt><dd>{j.address || '—'}</dd>
          <dt>Add-ons / notes</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{j.addons || '—'}</dd>
          <dt>Price · pays by</dt><dd>{j.price != null ? `$${Number(j.price)}` : '—'} · {j.payment_pref || 'unknown'}</dd>
          <dt>Crew pay</dt><dd>{payText(j) || '—'}</dd>
          {j.started_at && <><dt>Clocked</dt><dd>{fmtDateTime(j.started_at)} → {j.finished_at ? fmtDateTime(j.finished_at) : 'still going'}{j.hours ? ` (${fmtDuration(Number(j.hours) * 60)})` : ''}</dd></>}
        </dl>
        {photos.length > 0 && (
          <>
            <h3 style={{ marginTop: '1rem' }}>Photos</h3>
            <div className="photos">
              {photos.map((p) => <a key={p.id} href={`/api/photos/${p.id}`} target="_blank"><img src={`/api/photos/${p.id}`} alt="" /></a>)}
            </div>
          </>
        )}
      </div>

      {isRequest && (
        <form action={resendRequest} className="card row">
          <input type="hidden" name="id" value={id} />
          <span>Re-send request to</span>
          <select name="offer_to" style={{ width: 'auto', flex: 1 }} defaultValue="all">
            <option value="all">All crews</option>
            {crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="small secondary">Re-send</button>
        </form>
      )}

      <h2>Edit</h2>
      <form action={editJob} className="card">
        <input type="hidden" name="id" value={id} />
        <div className="grid2">
          <div className="field"><label>Client</label>
            <select name="client_id" defaultValue={j.client_id || 0}>
              <option value={0}>—</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="field"><label>Status</label>
            <select name="status" defaultValue={j.status}>
              <option value="requested">Waiting on crew</option>
              <option value="suggested">New times suggested</option>
              <option value="scheduled">Scheduled</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div className="field"><label>Date</label><input type="date" name="date" defaultValue={local.date} /></div>
          <div className="field"><label>Start time</label><input type="time" name="time" defaultValue={local.time} /></div>
          <div className="field"><label>Estimated hours</label><input name="hours" type="number" step="0.5" defaultValue={j.duration_min / 60} /></div>
          <div className="field"><label>Crew {isRequest && '(offered to)'}</label>
            <select name="crew_id" defaultValue={j.crew_id || j.offered_to_crew_id || 0}>
              <option value={0}>{isRequest ? 'All crews' : '—'}</option>
              {crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="field"><label>Clean type</label>
            <select name="clean_type" defaultValue={j.clean_type || ''}>
              <option value="">—</option>
              {[...new Set([...CLEAN_TYPES, j.clean_type].filter(Boolean))].map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="field"><label>Address</label><input name="address" defaultValue={j.address || ''} /></div>
          <div className="field"><label>Price to client ($)</label><input name="price" defaultValue={j.price ?? ''} /></div>
          <div className="field"><label>Crew pay range ($)</label>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input name="pay_min" defaultValue={j.pay_min ?? ''} /><span>–</span><input name="pay_max" defaultValue={j.pay_max ?? ''} />
            </div>
          </div>
          <div className="field"><label>Final crew pay ($)</label><input name="cleaner_pay" defaultValue={j.cleaner_pay ?? ''} /></div>
          <div className="field"><label>Actual hours</label><input name="actual_hours" defaultValue={j.hours ?? ''} /></div>
        </div>
        <div className="field"><label>Add-ons / notes</label><textarea name="addons" defaultValue={j.addons || ''} /></div>
        <div className="row between">
          <button>Save</button>
          {j.notion_id && <a className="small" href={`https://www.notion.so/${j.notion_id}`} target="_blank">Open in Notion ↗</a>}
        </div>
      </form>

      {j.status !== 'cancelled' && (
        <form action={cancelJobAction} style={{ marginTop: '1rem' }}>
          <input type="hidden" name="id" value={id} />
          <button className="danger small">Cancel this job</button>
          <span className="hint"> Removes it from the crew’s calendar. Doesn’t text anyone.</span>
        </form>
      )}
    </div>
  );
}
