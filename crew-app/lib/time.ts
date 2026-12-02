// All times are shown and entered in Austin time, whatever timezone the server runs in.
export const TZ = 'America/Chicago';

function partsInTz(d: Date) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(d)) p[x.type] = x.value;
  return p;
}

/** Offset (minutes) of TZ from UTC at a given instant, e.g. -360 for CST. */
function tzOffsetMin(d: Date) {
  const p = partsInTz(d);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - d.getTime()) / 60000);
}

/** "2026-12-04" + "09:30" in Austin time -> Date */
export function fromLocal(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (time || '00:00').split(':').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const off1 = tzOffsetMin(guess);
  const t = new Date(guess.getTime() - off1 * 60000);
  const off2 = tzOffsetMin(t);
  return off1 === off2 ? t : new Date(guess.getTime() - off2 * 60000);
}

/** Date -> { date: "2026-12-04", time: "09:30" } in Austin time */
export function toLocal(d: Date | string) {
  const p = partsInTz(new Date(d));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

export function localDateKey(d: Date | string) {
  return toLocal(d).date;
}

export function todayKey() {
  return localDateKey(new Date());
}

export function addDaysKey(key: string, days: number) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Monday of the week containing the given date key. */
export function weekStartKey(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDaysKey(key, dow === 0 ? -6 : 1 - dow);
}

const loc = (lang: string) => (lang === 'es' ? 'es-US' : 'en-US');

export function fmtTime(d: Date | string, lang = 'en') {
  return new Date(d).toLocaleTimeString(loc(lang), { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
}

export function fmtDay(d: Date | string, lang = 'en') {
  return new Date(d).toLocaleDateString(loc(lang), { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
}

export function fmtDayKey(key: string, lang = 'en') {
  return fmtDay(fromLocal(key, '12:00'), lang);
}

export function fmtDateTime(d: Date | string, lang = 'en') {
  return `${fmtDay(d, lang)}, ${fmtTime(d, lang)}`;
}

export function fmtDuration(min: number, lang = 'en') {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (lang === 'es') return h ? `${h} h ${m} min` : `${m} min`;
  return h ? `${h}h ${m}m` : `${m}m`;
}

export type Repeat = 'none' | 'weekly' | 'biweekly' | 'monthly';

/** Expand a (possibly repeating) event into its start times that fall inside [from, to). */
export function occurrences(start: Date, repeat: Repeat, from: Date, to: Date): Date[] {
  const out: Date[] = [];
  if (repeat === 'none') {
    if (start >= from && start < to) out.push(start);
    return out;
  }
  const { date, time } = toLocal(start);
  let i = 0;
  let key = date;
  // Walk forward in local dates so the time of day stays put across DST changes.
  while (i < 1000) {
    const occ = fromLocal(key, time);
    if (occ >= to) break;
    if (occ >= from) out.push(occ);
    i++;
    if (repeat === 'weekly') key = addDaysKey(date, 7 * i);
    else if (repeat === 'biweekly') key = addDaysKey(date, 14 * i);
    else {
      const [y, m, d] = date.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1 + i, 1));
      const daysInMonth = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
      dt.setUTCDate(Math.min(d, daysInMonth));
      key = dt.toISOString().slice(0, 10);
    }
  }
  return out;
}
