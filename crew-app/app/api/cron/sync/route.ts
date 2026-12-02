import { syncFromNotion, notionEnabled } from '@/lib/notion';
import { announceRequest } from '@/lib/jobs';

export const dynamic = 'force-dynamic';

/** Called every 5 minutes by netlify/functions/sync.mts. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Unauthorized', { status: 401 });
  if (!notionEnabled()) return Response.json({ skipped: 'Notion not connected' });
  const r = await syncFromNotion();
  for (const id of r.newRequests) await announceRequest(id);
  return Response.json(r);
}
