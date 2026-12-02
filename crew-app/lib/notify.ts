import 'server-only';
import { sql } from './db';
import { sendText } from './sms';

/** Log to your Activity feed, and text you for the events that matter. */
export async function notifyAdmin(opts: { kind: string; message: string; jobId?: number; crewId?: number; text?: boolean }) {
  await sql`insert into activity (kind, message, job_id, crew_id)
    values (${opts.kind}, ${opts.message}, ${opts.jobId ?? null}, ${opts.crewId ?? null})`;
  const textOn = (process.env.TEXT_ADMIN_ALERTS ?? 'true').toLowerCase() !== 'false';
  if (opts.text !== false && textOn && process.env.ADMIN_PHONE) {
    // Alerts to you always go to you, so they skip the test-mode prefix logic by targeting your own number.
    await sendText(process.env.ADMIN_PHONE, `ATX app: ${opts.message}`, 'you');
  }
}

/** Text everyone on a crew (e.g. "new job request, open the app"). */
export async function textCrew(crewId: number, msg: { en: string; es: string }) {
  const members = await sql`select name, phone, lang from users where crew_id = ${crewId} and active and role = 'crew'`;
  for (const m of members) {
    await sendText(m.phone, m.lang === 'es' ? msg.es : msg.en, `${m.name} (crew)`);
  }
}
