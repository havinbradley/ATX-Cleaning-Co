import Link from 'next/link';
import { requireCrew } from '@/lib/auth';
import { dict } from '@/lib/i18n';
import { calendarItems } from '@/lib/jobs';
import { vapidKeys } from '@/lib/push';
import PushToggle from '@/components/PushToggle';
import { addDaysKey, fmtDayKey, fmtTime, fromLocal, localDateKey, todayKey } from '@/lib/time';

export const dynamic = 'force-dynamic';

const SPAN = 14;

export default async function CrewSchedule({ searchParams }: { searchParams: Promise<{ week?: string; m?: string }> }) {
  const { user, crew, viewingAs } = await requireCrew();
  const vapid = viewingAs ? null : (await vapidKeys()).publicKey;
  const t = dict(user.lang);
  const sp = await searchParams;
  const start = sp.week || todayKey();
  const days = Array.from({ length: SPAN }, (_, i) => addDaysKey(start, i));
  const items = await calendarItems([crew.id], fromLocal(start, '00:00'), fromLocal(addDaysKey(start, SPAN), '00:00'));
  const today = todayKey();

  return (
    <div>
      {sp.m === 'added' && <div className="flash ok">✓ {t.save}</div>}
      {vapid && <PushToggle publicKey={vapid} lang={user.lang} compact />}
      <div className="row between">
        <h1 style={{ margin: 0 }}>{t.schedule}</h1>
        <div className="row">
          <Link className="btn secondary small" href={`/crew?week=${addDaysKey(start, -SPAN)}`}>{t.prev}</Link>
          <Link className="btn secondary small" href={`/crew?week=${addDaysKey(start, SPAN)}`}>{t.next}</Link>
        </div>
      </div>
      {days.map((d) => {
        const list = items.filter((i) => localDateKey(i.start) === d);
        if (!list.length && d !== today) return null;
        return (
          <div key={d}>
            <div className={`agenda-day ${d === today ? 'today' : ''}`}>{d === today ? `${t.today} · ` : ''}{fmtDayKey(d, user.lang)}</div>
            {list.length === 0 && <p className="muted small">{t.noJobs}</p>}
            {list.map((i) => {
              const href = i.jobId ? `/crew/jobs/${i.jobId}` : i.personalId ? `/crew/personal/${i.personalId}` : null;
              const body = (
                <>
                  <div className="time">{fmtTime(i.start, user.lang)}</div>
                  <div>
                    <div className="what">{i.title}</div>
                    <div className="small muted">
                      {i.kind === 'job' ? t.atxJob : i.kind === 'personal' ? t.mine : t.calendarBusy}
                      {i.status === 'completed' && ` · ✓ ${t.completed}`}
                      {i.status === 'in_progress' && ` · ${t.inProgress}`}
                    </div>
                    {i.address && <div className="small">{i.address}</div>}
                  </div>
                </>
              );
              const cls = `item ${i.kind === 'job' ? '' : 'personal'}`;
              return href ? (
                <Link key={i.key} href={href} className={cls} style={{ ['--c' as any]: crew.color }}>{body}</Link>
              ) : (
                <div key={i.key} className={cls}>{body}</div>
              );
            })}
          </div>
        );
      })}
      {items.length === 0 && <p className="muted" style={{ marginTop: '1rem' }}>{t.noJobs}</p>}
      {vapid && <div style={{ marginTop: '1.5rem' }}><PushToggle publicKey={vapid} lang={user.lang} /></div>}
    </div>
  );
}
