import Link from 'next/link';
import { sql } from '@/lib/db';
import { calendarItems } from '@/lib/jobs';
import { addDaysKey, fmtDayKey, fmtTime, fromLocal, localDateKey, todayKey, weekStartKey } from '@/lib/time';

export const dynamic = 'force-dynamic';

export default async function AdminCalendar({ searchParams }: { searchParams: Promise<{ week?: string; crew?: string }> }) {
  const sp = await searchParams;
  const crews = await sql`select * from crews where active order by id`;
  const start = weekStartKey(sp.week || todayKey());
  const days = Array.from({ length: 7 }, (_, i) => addDaysKey(start, i));
  const selected = sp.crew ? crews.filter((c) => String(c.id) === sp.crew) : crews;
  const items = await calendarItems(selected.map((c) => c.id), fromLocal(start, '00:00'), fromLocal(addDaysKey(start, 7), '00:00'), { includeRequests: !sp.crew });
  const today = todayKey();
  const q = (week: string, crew?: string) => `/admin/calendar?week=${week}${crew ? `&crew=${crew}` : ''}`;

  return (
    <div>
      <div className="row between">
        <h1>Calendar</h1>
        <div className="row">
          <Link className="btn secondary small" href={q(addDaysKey(start, -7), sp.crew)}>← Prev</Link>
          <Link className="btn secondary small" href={q(todayKey(), sp.crew)}>This week</Link>
          <Link className="btn secondary small" href={q(addDaysKey(start, 7), sp.crew)}>Next →</Link>
        </div>
      </div>
      <div className="row" style={{ marginBottom: '1rem' }}>
        <Link className={`pill ${sp.crew ? 'gray' : ''}`} href={q(start)}>All crews</Link>
        {crews.map((c) => (
          <Link key={c.id} className={`pill ${sp.crew === String(c.id) ? '' : 'gray'}`} href={q(start, String(c.id))}>
            <span className="dot" style={{ background: c.color }} /> {c.name}
          </Link>
        ))}
        <span className="small muted">Striped = crew’s own jobs / busy. Dashed = waiting on a crew.</span>
      </div>
      <div className="week">
        {days.map((d) => {
          const list = items.filter((i) => localDateKey(i.start) === d);
          return (
            <div key={d} className={`day ${d === today ? 'today' : ''}`}>
              <div className="dayhead">{fmtDayKey(d)}</div>
              {list.map((i) => {
                const style = { ['--c' as any]: i.color || '#98a2b3' };
                const inner = (
                  <>
                    <div className="t">{fmtTime(i.start)}–{fmtTime(i.end)}</div>
                    <div>{i.kind === 'personal' || i.kind === 'google' ? `Busy: ${i.title}` : i.title}</div>
                    {i.crewName && <div className="muted">{i.crewName}{i.kind === 'job' && i.status === 'completed' ? ' · done' : ''}</div>}
                  </>
                );
                return i.jobId ? (
                  <Link key={i.key} href={`/admin/jobs/${i.jobId}`} className={`ev ${i.kind}`} style={style}>{inner}</Link>
                ) : (
                  <div key={i.key} className={`ev ${i.kind}`} style={style}>{inner}</div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
