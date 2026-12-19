import Link from 'next/link';
import { sql } from '@/lib/db';
import { createJobRequest } from '../../../actions/admin';
import JobForm from './JobForm';

export const dynamic = 'force-dynamic';

export default async function NewJob({ searchParams }: { searchParams: Promise<{ client?: string; e?: string }> }) {
  const sp = await searchParams;
  const clients = await sql`select id, name, address, bedrooms, bathrooms, sqft, assigned_crew_id, notes, payment_pref from clients
    where coalesce(status,'') <> 'Inactive' order by name`;
  const crews = await sql`select id, name from crews where active order by id`;
  return (
    <div className="narrow" style={{ margin: '0 auto' }}>
      <h1>New job request</h1>
      {sp.e === 'date' && <div className="flash err">Pick a date.</div>}
      {crews.length === 0 && <div className="flash warn">Add a crew first on the <Link href="/admin/crews">Crews</Link> page.</div>}
      <p className="small muted">Client not listed? <Link href="/admin/clients/new">Add a client</Link>.</p>
      <JobForm clients={clients as any} crews={crews as any} action={createJobRequest} defaultClient={Number(sp.client) || undefined} />
    </div>
  );
}
