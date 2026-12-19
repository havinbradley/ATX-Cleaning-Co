import Link from 'next/link';
import { sql } from '@/lib/db';
import { fmtDateTime, fmtDuration } from '@/lib/time';
import { payText } from '@/lib/jobs';
import StatusPill from '@/components/StatusPill';

export const dynamic = 'force-dynamic';

const FILTERS: Record<string, string[]> = {
  upcoming: ['requested', 'suggested', 'scheduled', 'in_progress'],
  completed: ['completed'],
  cancelled: ['cancelled'],
};

export default async function Jobs({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const f = (await searchParams).f || 'upcoming';
  const statuses = FILTERS[f] || FILTERS.upcoming;
  const jobs = await sql`select j.*, c.name as client_name, c.payment_pref, cr.name as crew_name, oc.name as offered_name
    from jobs j left join clients c on c.id = j.client_id left join crews cr on cr.id = j.crew_id left join crews oc on oc.id = j.offered_to_crew_id
    where j.status = any(${statuses})
    order by j.starts_at ${f === 'upcoming' ? sql`asc` : sql`desc`} nulls last limit 200`;
  return (
    <div>
      <div className="row between">
        <h1>Jobs</h1>
        <Link className="btn" href="/admin/jobs/new">+ New job request</Link>
      </div>
      <div className="row" style={{ marginBottom: '1rem' }}>
        {Object.keys(FILTERS).map((k) => (
          <Link key={k} href={`/admin/jobs?f=${k}`} className={`pill ${k === f ? '' : 'gray'}`}>{k[0].toUpperCase() + k.slice(1)}</Link>
        ))}
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>When</th><th>Client</th><th>Crew</th><th>Status</th><th>Price</th><th>Crew pay</th><th>Time</th></tr></thead>
          <tbody>
            {jobs.length === 0 && <tr><td colSpan={7} className="muted">None.</td></tr>}
            {jobs.map((j) => (
              <tr key={j.id}>
                <td><Link href={`/admin/jobs/${j.id}`}>{j.starts_at ? fmtDateTime(j.starts_at) : 'No date'}</Link></td>
                <td>{j.client_name}<div className="small muted">{j.clean_type}</div></td>
                <td>{j.crew_name || (j.status === 'requested' || j.status === 'suggested' ? <span className="muted">→ {j.offered_name || 'all'}</span> : '')}</td>
                <td><StatusPill status={j.status} /></td>
                <td>{j.price != null ? `$${Number(j.price)}` : ''}<div className="small muted">{j.payment_pref}</div></td>
                <td>{payText(j)}</td>
                <td>{j.hours ? fmtDuration(Number(j.hours) * 60) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
