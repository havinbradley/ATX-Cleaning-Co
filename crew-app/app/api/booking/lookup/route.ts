import { json, preflight, readJson, throttled } from '@/lib/publicApi';
import { lookupClient } from '@/lib/booking';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (throttled(req, 20)) return json(req, { ok: false, error: 'Too many tries. Please text us at (512) 766-8702.' }, 429);
  const body = await readJson(req);
  if (!body) return json(req, { ok: false, error: 'Bad request' }, 400);
  try {
    return json(req, await lookupClient(String(body.phone || '')));
  } catch (e) {
    console.error('booking lookup', e);
    return json(req, { ok: false, error: 'Couldn’t look that up. Please text us at (512) 766-8702.' }, 500);
  }
}

export const OPTIONS = preflight;
