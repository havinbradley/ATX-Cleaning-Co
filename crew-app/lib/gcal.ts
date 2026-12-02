import 'server-only';
import { SignJWT, importPKCS8 } from 'jose';
import { TZ, Repeat } from './time';

/**
 * Google Calendar through a service account (a robot Google user).
 * The app creates one calendar per crew and shares it with ADMIN_GOOGLE_EMAIL,
 * so every crew calendar also shows up in your normal Google Calendar.
 */
type SA = { client_email: string; private_key: string };

function serviceAccount(): SA | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const json = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function googleEnabled() {
  return !!serviceAccount();
}

let cached: { token: string; exp: number } | null = null;

async function token() {
  const sa = serviceAccount();
  if (!sa) throw new Error('Google not connected');
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const key = await importPKCS8(sa.private_key, 'RS256');
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/calendar' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(sa.client_email)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!r.ok) throw new Error(`Google auth failed: ${r.status} ${await r.text()}`);
  const j = await r.json();
  cached = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

async function g(path: string, init: RequestInit = {}) {
  const r = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  if (r.status === 204) return null;
  if (!r.ok) throw new Error(`Google Calendar ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}

export async function createCrewCalendar(name: string): Promise<string> {
  const cal = await g('/calendars', { method: 'POST', body: JSON.stringify({ summary: `ATX Crew: ${name}`, timeZone: TZ }) });
  const admin = process.env.ADMIN_GOOGLE_EMAIL;
  if (admin) {
    await g(`/calendars/${encodeURIComponent(cal.id)}/acl?sendNotifications=false`, {
      method: 'POST',
      body: JSON.stringify({ role: 'owner', scope: { type: 'user', value: admin } }),
    });
  }
  return cal.id;
}

const RRULE: Record<Repeat, string | null> = {
  none: null,
  weekly: 'RRULE:FREQ=WEEKLY',
  biweekly: 'RRULE:FREQ=WEEKLY;INTERVAL=2',
  monthly: 'RRULE:FREQ=MONTHLY',
};

export type CalEvent = {
  summary: string;
  description?: string;
  location?: string;
  start: Date;
  durationMin: number;
  repeat?: Repeat;
  atxRef: string; // e.g. "job:12" or "personal:4"
  color?: string;
};

function body(e: CalEvent) {
  const end = new Date(e.start.getTime() + e.durationMin * 60000);
  const rule = RRULE[e.repeat || 'none'];
  return {
    summary: e.summary,
    description: e.description,
    location: e.location,
    start: { dateTime: e.start.toISOString(), timeZone: TZ },
    end: { dateTime: end.toISOString(), timeZone: TZ },
    recurrence: rule ? [rule] : [],
    extendedProperties: { private: { atx: e.atxRef } },
  };
}

/** Create or update an event. Returns the Google event id. */
export async function upsertEvent(calendarId: string, eventId: string | null, e: CalEvent): Promise<string> {
  const cal = encodeURIComponent(calendarId);
  if (eventId) {
    try {
      const ev = await g(`/calendars/${cal}/events/${encodeURIComponent(eventId)}`, { method: 'PUT', body: JSON.stringify(body(e)) });
      return ev.id;
    } catch (err: any) {
      if (!/ 404| 410/.test(err.message)) throw err;
    }
  }
  const ev = await g(`/calendars/${cal}/events`, { method: 'POST', body: JSON.stringify(body(e)) });
  return ev.id;
}

export async function deleteEvent(calendarId: string, eventId: string) {
  try {
    await g(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, { method: 'DELETE' });
  } catch (err: any) {
    if (!/ 404| 410/.test(err.message)) throw err;
  }
}

/** Events someone added straight in Google Calendar (not created by this app), expanded into single instances. */
export async function listOutsideEvents(calendarId: string, from: Date, to: Date) {
  const q = new URLSearchParams({
    timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250',
  });
  const j = await g(`/calendars/${encodeURIComponent(calendarId)}/events?${q}`);
  return (j.items || [])
    .filter((it: any) => !it.extendedProperties?.private?.atx && it.status !== 'cancelled')
    .map((it: any) => ({
      id: it.id as string,
      title: (it.summary as string) || 'Busy',
      start: new Date(it.start.dateTime || `${it.start.date}T00:00:00`),
      end: new Date(it.end.dateTime || `${it.end.date}T00:00:00`),
      allDay: !it.start.dateTime,
    }));
}
