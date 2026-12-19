import { requireAdmin } from '@/lib/auth';
import { sql } from '@/lib/db';
import AdminNav from '@/components/AdminNav';
import { logoutAction } from '../actions/auth';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const [{ n }] = await sql`select count(*)::int as n from activity where not seen and kind <> 'text'`;
  return (
    <>
      <nav className="topbar">
        <AdminNav unseen={n} />
        <span className="spacer" />
        <form action={logoutAction}><button className="small secondary">Log out</button></form>
      </nav>
      <main className="page">{children}</main>
    </>
  );
}
