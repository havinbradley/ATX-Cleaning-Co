import Link from 'next/link';
import { requireCrew } from '@/lib/auth';
import { dict } from '@/lib/i18n';
import { openRequests } from '@/lib/crewdata';
import { homeSize, payText } from '@/lib/jobs';
import { fmtDateTime } from '@/lib/time';

export const dynamic = 'force-dynamic';

export default async function CrewRequests() {
  const { user, crew } = await requireCrew();
  const t = dict(user.lang);
  const reqs = await openRequests(crew.id);
  return (
    <div>
      <h1>{t.requests}</h1>
      {reqs.length === 0 && <p className="muted">{t.noRequests}</p>}
      {reqs.map((j) => (
        <Link key={j.id} href={`/crew/jobs/${j.id}`} className="card link" style={{ display: 'block' }}>
          <div className="row between">
            <b>{fmtDateTime(j.starts_at, user.lang)}</b>
            {j.i_suggested
              ? <span className="pill amber">{t.timesSuggested.split('.')[0]}</span>
              : <span className="pill">{j.offered_to_crew_id ? t.forYou : t.open}</span>}
          </div>
          <div style={{ marginTop: '.3rem' }}>{homeSize(j) || j.clean_type}</div>
          <div className="small muted">{j.address}</div>
          {payText(j) && <div style={{ marginTop: '.3rem', fontWeight: 700 }}>{t.pay}: {payText(j)}</div>}
        </Link>
      ))}
    </div>
  );
}
