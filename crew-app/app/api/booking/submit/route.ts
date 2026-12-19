import { json, preflight, readJson, throttled } from '@/lib/publicApi';
import { submitBooking } from '@/lib/booking';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (throttled(req, 8)) return json(req, { ok: false, error: 'Too many tries. Please text us at (512) 766-8702.' }, 429);
  const body = await readJson(req);
  if (!body) return json(req, { ok: false, error: 'Bad request' }, 400);
  // Honeypot: a hidden field people never see. Bots fill it in; pretend it worked.
  if (body.company) return json(req, { ok: true, status: 'pending' });
  try {
    const r = await submitBooking(body);
    return json(req, r, r.ok ? 200 : 400);
  } catch (e) {
    console.error('booking submit', e);
    return json(req, { ok: false, error: 'Something went wrong. Please text us at (512) 766-8702.' }, 500);
  }
}

export const OPTIONS = preflight;
