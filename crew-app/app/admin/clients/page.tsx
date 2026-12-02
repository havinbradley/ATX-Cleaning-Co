import Link from 'next/link';
import { sql } from '@/lib/db';
import { setClientCrew } from '../../actions/admin';

export const dynamic = 'force-dynamic';

export default async function Clients({ searchParams }: { searchParams: Promise<{ q?: string; saved?: string; all?: string }> }) {
  const sp = await searchParams;
  const q = `%${sp.q || ''}%`;
  const clients = await sql`select c.*, (select max(starts_at) from jobs where client_id = c.id and status = 'completed') as last_clean
    from clients c where (c.name ilike ${q} or coalesce(c.address,'') ilike ${q})
    ${sp.all ? sql`` : sql`and coalesce(c.status,'') <> 'Inactive'`}
    order by c.name`;
  const crews = await sql`select id, name, color from crews where active order by id`;
  return (
    <div>
      <div className="row between">
        <h1>Clients</h1>
        <Link className="btn" href="/admin/clients/new">+ Add client</Link>
      </div>
      {sp.saved && <div className="flash ok">Saved and synced to Notion.</div>}
      <form className="row" style={{ marginBottom: '1rem' }}>
        <input name="q" defaultValue={sp.q} placeholder="Search name or address" style={{ maxWidth: 320 }} />
        <button className="secondary small">Search</button>
        <Link className="small" href={sp.all ? '/admin/clients' : '/admin/clients?all=1'}>{sp.all ? 'Hide inactive' : 'Show inactive'}</Link>
      </form>
      <p className="small muted">“Regular crew” means new requests for that client go only to that crew.</p>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Name</th><th>Home</th><th>Pays by</th><th>Status</th><th>Regular crew</th><th></th></tr></thead>
          <tbody>
            {clients.length === 0 && <tr><td colSpan={6} className="muted">No clients yet. Add one, or connect Notion on Settings to import yours.</td></tr>}
            {clients.map((c) => (
              <tr key={c.id}>
                <td><Link href={`/admin/clients/${c.id}`}>{c.name}</Link><div className="small muted">{c.phone}</div></td>
                <td className="small">{[c.bedrooms && `${Number(c.bedrooms)} bd`, c.bathrooms && `${Number(c.bathrooms)} ba`, c.sqft && `${Number(c.sqft)} sf`].filter(Boolean).join(' · ')}</td>
                <td className="small">{c.payment_pref}</td>
                <td className="small">{c.status}{c.tag ? ` · ${c.tag}` : ''}</td>
                <td>
                  <form action={setClientCrew} className="row" style={{ flexWrap: 'nowrap' }}>
                    <input type="hidden" name="id" value={c.id} />
                    <select name="assigned_crew_id" defaultValue={c.assigned_crew_id || 0} style={{ minWidth: 120 }}>
                      <option value={0}>Any crew</option>
                      {crews.map((cr) => <option key={cr.id} value={cr.id}>{cr.name}</option>)}
                    </select>
                    <button className="small secondary">Set</button>
                  </form>
                </td>
                <td><Link className="btn small secondary" href={`/admin/jobs/new?client=${c.id}`}>Request</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
