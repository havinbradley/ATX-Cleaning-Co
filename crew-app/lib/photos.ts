import 'server-only';
import { sql } from './db';

/**
 * Photos go to Supabase Storage (bucket "job-photos", created automatically) when
 * SUPABASE_URL + SUPABASE_SERVICE_KEY are set; otherwise they're kept in the database.
 * The phone shrinks each photo to ~1600px before upload, so they're small either way.
 */
const BUCKET = 'job-photos';

function storage() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  return url && key ? { url: url.replace(/\/$/, ''), key } : null;
}

let bucketReady = false;
async function ensureBucket(s: { url: string; key: string }) {
  if (bucketReady) return;
  await fetch(`${s.url}/storage/v1/bucket`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${s.key}`, apikey: s.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
  }); // 409 if it already exists, which is fine
  bucketReady = true;
}

export async function savePhoto(jobId: number, userId: number, bytes: Buffer, mime: string) {
  const s = storage();
  if (s) {
    await ensureBucket(s);
    const path = `job-${jobId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const r = await fetch(`${s.url}/storage/v1/object/${BUCKET}/${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.key}`, apikey: s.key, 'Content-Type': mime },
      body: new Uint8Array(bytes),
    });
    if (!r.ok) throw new Error(`Photo upload failed: ${r.status}`);
    await sql`insert into photos (job_id, storage_path, mime, uploaded_by) values (${jobId}, ${path}, ${mime}, ${userId})`;
  } else {
    await sql`insert into photos (job_id, data, mime, uploaded_by) values (${jobId}, ${bytes}, ${mime}, ${userId})`;
  }
}

export async function loadPhoto(id: number): Promise<{ bytes: Buffer; mime: string; jobId: number } | null> {
  const p = (await sql`select * from photos where id = ${id}`)[0];
  if (!p) return null;
  if (p.data) return { bytes: p.data, mime: p.mime, jobId: p.job_id };
  const s = storage();
  if (!s) return null;
  const r = await fetch(`${s.url}/storage/v1/object/${BUCKET}/${p.storage_path}`, {
    headers: { Authorization: `Bearer ${s.key}`, apikey: s.key },
  });
  if (!r.ok) return null;
  return { bytes: Buffer.from(await r.arrayBuffer()), mime: p.mime, jobId: p.job_id };
}
