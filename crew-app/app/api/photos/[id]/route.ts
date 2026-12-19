import { currentUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { loadPhoto } from '@/lib/photos';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) return new Response('Unauthorized', { status: 401 });
  const p = await loadPhoto(Number((await params).id));
  if (!p) return new Response('Not found', { status: 404 });
  if (u.role !== 'admin') {
    const j = (await sql`select crew_id from jobs where id = ${p.jobId}`)[0];
    if (!j || j.crew_id !== u.crew_id) return new Response('Forbidden', { status: 403 });
  }
  return new Response(new Uint8Array(p.bytes), { headers: { 'Content-Type': p.mime, 'Cache-Control': 'private, max-age=86400' } });
}
