import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sql } from '@/lib/db';
import { fmtDateTime, fmtDuration } from '@/lib/time';
import { conflicts } from '@/lib/jobs';
import { findClient, getRules } from '@/lib/booking';
import { SERVICES, SIZES, FREQUENCIES } from '@/lib/pricing';
import { approveBookingAction, declineBookingAction } from '../../../actions/bookings';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, string> = {
  pending: 'Waiting on you', approved: 'Approved', declined: 'Declined',
  auto_sent: 'Sent to regular crew', auto_scheduled: 'Put on the calendar',
};

export default async function BookingDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const id = Number((await params).id);
  const sp = await searchParams;
  const b = (await sql`select b.*, cr.name as crew_name from bookings b left join crews cr on cr.id = b.crew_id where b.id = ${id}`)[0];
  if (!b) notFound();
  const crews = await sql`select id, name from crews where active order by id`;
  const rules = await getRules();
  // A client added since they booked (or one under a different phone) still gets recognized here.
  const match = b.client_id
    ? (await sql`select c.*, cr.name as crew_name from clients c left join crews cr on cr.id = c.assigned_crew_id where c.id = ${b.client_id}`)[0]
    : await findClient(b.phone, b.email);
  const clients = await sql`select id, name, phone from clients order by name`;
  const crewBusy = [];
  for (const c of crews) {
    const list = await conflicts(c.id, new Date(b.starts_at), b.duration_min);
    crewBusy.push({ ...c, busy: list.filter((i) => i.jobId !== b.job_id) });
  }
  const svc = SERVICES.find((x) => x.key === b.service);
  const size = SIZES.find((x) => x.key === b.size);
  const freq = FREQUENCIES.find((x) => x.key === b.frequency);
  const pending = b.status === 'pending';
  const autoPay = rules.crewPayPct && b.price != null ? Math.round((Number(b.price) * rules.crewPayPct) / 100) : '';

  return (
    <div className="narrow" style={{ margin: '0 auto' }}>
      <p className="small"><Link href="/admin">← Home</Link></p>
      {sp.e === 'done' && <div className="flash warn">This booking was already handled.</div>}
      <div className="row between">
        <h1 style={{ margin: 0 }}>{b.name}</h1>
        <span className={`pill ${pending ? 'amber' : b.status === 'declined' ? 'red' : 'green'}`}>{STATUS[b.status]}</span>
      </div>
      <p className="muted">
        Online booking · {fmtDateTime(b.starts_at)} · {fmtDuration(b.duration_min)} est. · <b>${Number(b.price)}</b>
      </p>

      <div className="card detail">
        <dl style={{ margin: 0 }}>
          <dt>Client</dt>
          <dd>
            {match
              ? <>Existing client: <Link href={`/admin/clients/${match.id}`}>{match.name}</Link>{match.crew_name ? ` · regular crew ${match.crew_name}` : ' · no regular crew yet'}</>
              : <span className="pill amber">New client</span>}
          </dd>
          <dt>Phone · email</dt><dd>{b.phone} · {b.email || '—'}</dd>
          <dt>Address</dt><dd>{b.address || '—'}</dd>
          <dt>Clean</dt><dd>{svc?.label || b.clean_type}, {size?.label || '—'}{freq && freq.key !== 'once' ? ` · wants ${freq.label.toLowerCase()}` : ''}</dd>
          <dt>Add-ons</dt><dd>{b.addons_text || '—'}</dd>
          <dt>Notes</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{b.notes || '—'}</dd>
          <dt>Pays by</dt><dd>{b.payment_pref || '—'}</dd>
          <dt>Booked</dt><dd>{fmtDateTime(b.created_at)}</dd>
          {b.job_id && <><dt>Job</dt><dd><Link href={`/admin/jobs/${b.job_id}`}>Open the job →</Link></dd></>}
          {b.decline_reason && <><dt>Declined because</dt><dd>{b.decline_reason}</dd></>}
        </dl>
      </div>

      {pending && (
        <>
          <h2>Approve</h2>
          <form action={approveBookingAction} className="card">
            <input type="hidden" name="id" value={b.id} />
            {!match && (
              <div className="field">
                <label>Client record</label>
                <select name="link_client_id" defaultValue="">
                  <option value="">Create a new client from this booking</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>Same person as: {c.name}{c.phone ? ` (${c.phone})` : ''}</option>)}
                </select>
              </div>
            )}
            <div className="field">
              <label>Crew</label>
              <select name="crew_id" defaultValue={b.crew_id || ''}>
                {crewBusy.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.id === b.crew_id ? ' (had the open slot)' : ''}{c.busy.length ? ' · busy then' : ' · free then'}
                  </option>
                ))}
              </select>
              {crewBusy.some((c) => c.busy.length) && (
                <div className="hint">
                  {crewBusy.filter((c) => c.busy.length).map((c) => `${c.name}: ${c.busy.map((i) => i.title).join(', ')}`).join(' · ')}
                </div>
              )}
            </div>
            <label className="row small" style={{ gap: '.4rem', marginBottom: '.8rem' }}>
              <input type="checkbox" name="make_regular" defaultChecked style={{ width: 'auto' }} /> Make this their regular crew (if they don’t have one)
            </label>
            <div className="field">
              <label>How</label>
              <select name="mode" defaultValue="request">
                <option value="request">Send to the crew to accept (they get a text)</option>
                <option value="schedule">Put it straight on the crew’s calendar</option>
              </select>
            </div>
            <div className="grid2">
              <div className="field"><label>Price ($)</label><input name="price" inputMode="decimal" defaultValue={Number(b.price)} /></div>
              <div className="field"><label>Hours</label><input name="hours" type="number" step="0.5" min="0.5" defaultValue={Math.round((b.duration_min / 60) * 2) / 2} /></div>
            </div>
            <div className="field">
              <label>Crew pay ($)</label>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input name="pay_min" inputMode="decimal" placeholder="min or exact" defaultValue={autoPay} />
                <span>–</span>
                <input name="pay_max" inputMode="decimal" placeholder="max (optional)" />
              </div>
            </div>
            <button className="big">Approve</button>
            <p className="hint">The client gets a confirmation text once the job is on a crew’s calendar.</p>
          </form>

          <h2>Decline</h2>
          <form action={declineBookingAction} className="card">
            <input type="hidden" name="id" value={b.id} />
            <div className="field"><label>Reason (optional, included in the text)</label><input name="reason" placeholder="We don’t service that area yet." /></div>
            <label className="row small" style={{ gap: '.4rem', marginBottom: '.8rem' }}>
              <input type="checkbox" name="text_client" defaultChecked style={{ width: 'auto' }} /> Text the client
            </label>
            <button className="secondary">Decline booking</button>
          </form>
        </>
      )}
    </div>
  );
}
