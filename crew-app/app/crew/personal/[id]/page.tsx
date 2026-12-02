import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCrew } from '@/lib/auth';
import { sql } from '@/lib/db';
import { dict } from '@/lib/i18n';
import { fmtDateTime, fmtDuration } from '@/lib/time';
import { deletePersonalAction } from '../../../actions/crew';

export const dynamic = 'force-dynamic';

export default async function PersonalEvent({ params }: { params: Promise<{ id: string }> }) {
  const { user, crew } = await requireCrew();
  const t = dict(user.lang);
  const e = (await sql`select * from personal_events where id = ${Number((await params).id)} and crew_id = ${crew.id}`)[0];
  if (!e) notFound();
  return (
    <div>
      <p className="small"><Link href="/crew">← {t.back}</Link></p>
      <h1>{e.title}</h1>
      <div className="card detail">
        <dl style={{ margin: 0 }}>
          <dt>{t.when}</dt><dd>{fmtDateTime(e.starts_at, user.lang)} · {fmtDuration(e.duration_min, user.lang)}</dd>
          <dt>{t.repeat}</dt><dd>{t[e.repeat as 'none']}</dd>
          {e.address && <><dt>{t.address}</dt><dd>{e.address}</dd></>}
          {e.notes && <><dt>{t.notes}</dt><dd>{e.notes}</dd></>}
        </dl>
      </div>
      <form action={deletePersonalAction} style={{ marginTop: '1rem' }}>
        <input type="hidden" name="id" value={e.id} />
        <button className="danger big">{t.delete}{e.repeat !== 'none' ? ` (${t[e.repeat as 'weekly']})` : ''}</button>
      </form>
    </div>
  );
}
