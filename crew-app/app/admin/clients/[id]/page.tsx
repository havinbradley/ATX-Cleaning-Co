import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sql } from '@/lib/db';
import { saveClient } from '../../../actions/admin';
import { fmtDateTime } from '@/lib/time';
import StatusPill from '@/components/StatusPill';

export const dynamic = 'force-dynamic';

export default async function ClientEdit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isNew = id === 'new';
  const c: any = isNew ? {} : (await sql`select * from clients where id = ${Number(id)}`)[0];
  if (!c) notFound();
  const crews = await sql`select id, name from crews where active order by id`;
  const history = isNew ? [] : await sql`select * from jobs where client_id = ${c.id} order by starts_at desc limit 20`;
  const opt = (list: string[], v: string | null) => [...new Set([...list, v].filter(Boolean))] as string[];

  return (
    <div className="narrow" style={{ margin: '0 auto' }}>
      <p className="small"><Link href="/admin/clients">← Clients</Link></p>
      <h1>{isNew ? 'Add client' : c.name}</h1>
      <form action={saveClient} className="card">
        {!isNew && <input type="hidden" name="id" value={c.id} />}
        <div className="field"><label>Name</label><input name="name" defaultValue={c.name || ''} required /></div>
        <div className="grid2">
          <div className="field"><label>Phone</label><input name="phone" type="tel" defaultValue={c.phone || ''} /></div>
          <div className="field"><label>Email</label><input name="email" type="email" defaultValue={c.email || ''} /></div>
        </div>
        <div className="field"><label>Address</label><input name="address" defaultValue={c.address || ''} /></div>
        <div className="grid2">
          <div className="field"><label>Bedrooms</label><input name="bedrooms" inputMode="decimal" defaultValue={c.bedrooms ?? ''} /></div>
          <div className="field"><label>Bathrooms</label><input name="bathrooms" inputMode="decimal" defaultValue={c.bathrooms ?? ''} /></div>
          <div className="field"><label>Sq ft</label><input name="sqft" inputMode="numeric" defaultValue={c.sqft ?? ''} /></div>
          <div className="field"><label>Pays by</label>
            <select name="payment_pref" defaultValue={c.payment_pref || ''}>
              <option value="">—</option>
              {opt(['Venmo', 'Zelle', 'CC', 'Cash'], c.payment_pref).map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
          <div className="field"><label>Status</label>
            <select name="status" defaultValue={c.status || 'Active'}>
              {opt(['Active', 'Inactive', 'Follow-up'], c.status).map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
          <div className="field"><label>Tag</label>
            <select name="tag" defaultValue={c.tag || ''}>
              <option value="">—</option>
              {opt(['Recurring', 'One-Time', 'Agent', 'Lead'], c.tag).map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
        </div>
        <div className="field"><label>Regular crew</label>
          <select name="assigned_crew_id" defaultValue={c.assigned_crew_id || 0}>
            <option value={0}>Any crew</option>
            {crews.map((cr) => <option key={cr.id} value={cr.id}>{cr.name}</option>)}
          </select>
          <div className="hint">New requests for this client go only to this crew.</div>
        </div>
        <div className="field"><label>Notes</label><textarea name="notes" defaultValue={c.notes || ''} /></div>
        <button>Save</button>
      </form>

      {history.length > 0 && (
        <>
          <h2>Cleans</h2>
          {history.map((j) => (
            <Link key={j.id} href={`/admin/jobs/${j.id}`} className="card link row between">
              <span>{j.starts_at ? fmtDateTime(j.starts_at) : 'No date'} · {j.clean_type || 'Clean'}</span>
              <StatusPill status={j.status} />
            </Link>
          ))}
        </>
      )}
    </div>
  );
}
