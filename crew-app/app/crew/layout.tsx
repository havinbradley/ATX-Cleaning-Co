import { requireCrew } from '@/lib/auth';
import { dict } from '@/lib/i18n';
import { openRequests } from '@/lib/crewdata';
import CrewTabs from '@/components/CrewTabs';
import { logoutAction, toggleLang } from '../actions/auth';
import { stopViewAs } from '../actions/admin';

export const dynamic = 'force-dynamic';

export default async function CrewLayout({ children }: { children: React.ReactNode }) {
  const { user, crew, viewingAs } = await requireCrew();
  const t = dict(user.lang);
  const reqs = (await openRequests(crew.id)).filter((r) => !r.i_suggested).length;
  return (
    <>
      {viewingAs && (
        <form action={stopViewAs} className="testbar row between">
          <span>{t.viewing} <b>{crew.name}</b>. Nothing here texts the real crew while test mode is on.</span>
          <button className="small secondary">{t.backToAdmin}</button>
        </form>
      )}
      <header className="crewtop">
        <b>{viewingAs ? crew.name : user.name.split(' ')[0]}</b>
        <div className="row">
          <form action={toggleLang}><button>{t.language}</button></form>
          {!viewingAs && <form action={logoutAction}><button>{t.logout}</button></form>}
        </div>
      </header>
      <main className="crew">{children}</main>
      <CrewTabs labels={{ schedule: t.schedule, requests: t.requests, addMine: t.addMine }} requests={reqs} />
    </>
  );
}
