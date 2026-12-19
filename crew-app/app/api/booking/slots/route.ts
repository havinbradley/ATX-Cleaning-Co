import { json, preflight, readJson, throttled } from '@/lib/publicApi';
import { availability } from '@/lib/booking';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (throttled(req, 120)) return json(req, { ok: false, error: 'Too many tries. Please text us at (512) 766-8702.' }, 429);
  const body = await readJson(req);
  if (!body) return json(req, { ok: false, error: 'Bad request' }, 400);
  try {
    return json(req, await availability(body));
  } catch (e) {
    console.error('booking slots', e);
    return json(req, { ok: false, error: 'Couldn’t load open times. Please text us at (512) 766-8702.' }, 500);
  }
}

export const OPTIONS = preflight;
