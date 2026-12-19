import { json, preflight } from '@/lib/publicApi';
import { publicConfig } from '@/lib/pricing';
import { getRules } from '@/lib/booking';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  let enabled = true;
  try {
    enabled = (await getRules()).enabled;
  } catch (e) {
    console.error('booking config', e);
  }
  return json(req, { ...publicConfig(), enabled });
}

export const OPTIONS = preflight;
