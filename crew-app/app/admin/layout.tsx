import { requireAdmin } from '@/lib/auth';
import { sql } from '@/lib/db';
import { testMode } from '@/lib/sms';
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
      {testMode() && (
        <div className="testbar">
          <b>Test mode:</b> every text (to crews and clients) goes to your phone instead. Push notifications still reach crews who turned them on. Turn off with TEST_MODE=false when you’re ready to go live.
        </div>
      )}
      <main className="page">{children}</main>
    </>
  );
}
