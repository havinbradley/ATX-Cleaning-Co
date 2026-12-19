import 'server-only';
import { NextResponse } from 'next/server';

// The booking form on atxcleaningco.com calls these endpoints. Normally it goes through the
// website's /api/booking proxy (same origin), but direct calls from these origins are allowed too.
const ALLOWED = [
  /^https:\/\/(www\.)?atxcleaningco\.com$/,
  /^https:\/\/[a-z0-9-]+(--[a-z0-9-]+)?\.netlify\.app$/,
  /^http:\/\/localhost(:\d+)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/,
];

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const extra = (process.env.BOOKING_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !(ALLOWED.some((r) => r.test(origin)) || extra.includes(origin))) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function json(req: Request, body: any, status = 200) {
  return NextResponse.json(body, { status, headers: { ...corsHeaders(req), 'Cache-Control': 'no-store' } });
}

export function preflight(req: Request) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

// Light per-instance throttle so a bot can't hammer the form. Serverless instances come and go,
// so this is a speed bump, not a wall; the honeypot field catches most junk.
const hits = new Map<string, number[]>();
export function throttled(req: Request, limit: number, windowMs = 10 * 60000) {
  const ip = req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > limit;
}

export async function readJson(req: Request) {
  try {
    const text = await req.text();
    if (text.length > 20000) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}
