import { currentUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { savePhoto } from '@/lib/photos';

export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return new Response('Unauthorized', { status: 401 });
  const form = await req.formData();
  const jobId = Number(form.get('job_id'));
  const file = form.get('photo') as File | null;
  if (!file || file.size > 8 * 1024 * 1024) return new Response('Bad photo', { status: 400 });
  const j = (await sql`select crew_id from jobs where id = ${jobId}`)[0];
  if (!j) return new Response('Not found', { status: 404 });
  // Crew can add photos to their own jobs; an admin can too (including while "trying it as" a crew).
  if (u.role !== 'admin' && j.crew_id !== u.crew_id) return new Response('Forbidden', { status: 403 });
  await savePhoto(jobId, u.id, Buffer.from(await file.arrayBuffer()), file.type || 'image/jpeg');
  return Response.json({ ok: true });
}
