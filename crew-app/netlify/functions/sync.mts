// Netlify runs this every 5 minutes to pull Notion changes into the app.
export default async () => {
  const base = process.env.URL;
  const r = await fetch(`${base}/api/cron/sync`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  console.log('notion sync', r.status, await r.text());
  return new Response('ok');
};

export const config = { schedule: '*/5 * * * *' };
