'use server';
import { requireAdmin } from '@/lib/auth';
import { sql } from '@/lib/db';
import { conflicts } from '@/lib/jobs';
import { fromLocal, fmtTime } from '@/lib/time';

/** For the new-request form: what's already on each crew's calendar around that time. */
export async function checkBusy(date: string, time: string, hours: number) {
  await requireAdmin();
  if (!date || !time) return [];
  const start = fromLocal(date, time);
  const crews = await sql`select id, name from crews where active order by id`;
  const out = [];
  for (const c of crews) {
    const list = await conflicts(c.id, start, Math.round((hours || 3) * 60));
    out.push({
      crewId: c.id,
      crew: c.name,
      busy: list.map((i) => `${fmtTime(i.start)}–${fmtTime(i.end)} ${i.kind === 'job' ? i.title : 'busy'}`),
    });
  }
  return out;
}
