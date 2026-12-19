import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { sql, ensureSchema } from './db';

const COOKIE = 'atx_session';
const VIEW_AS = 'atx_view_as';

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('SESSION_SECRET must be set (16+ characters)');
  return new TextEncoder().encode(s);
}

export function normalizePhone(p: string) {
  const digits = (p || '').replace(/\D/g, '');
  return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
}

export function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10);
}

export type SessionUser = {
  id: number;
  name: string;
  phone: string;
  role: 'admin' | 'crew';
  crew_id: number | null;
  lang: 'en' | 'es';
};

export async function login(phone: string, password: string): Promise<SessionUser | null> {
  await ensureSchema();
  const rows = await sql`select * from users where phone = ${normalizePhone(phone)} and active`;
  const u = rows[0];
  if (!u || !(await bcrypt.compare(password, u.password_hash))) return null;
  const token = await new SignJWT({ uid: u.id })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('90d')
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 90,
  });
  return u as unknown as SessionUser;
}

export async function logout() {
  const c = await cookies();
  c.delete(COOKIE);
  c.delete(VIEW_AS);
}

export async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    await ensureSchema();
    const rows = await sql`select id, name, phone, role, crew_id, lang from users where id = ${payload.uid as number} and active`;
    return (rows[0] as unknown as SessionUser) ?? null;
  } catch {
    return null;
  }
}

export async function requireAdmin() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (u.role !== 'admin') redirect('/crew');
  return u;
}

/** Crew pages: a crew member sees their crew; an admin can "view as" any crew to test. */
export async function requireCrew() {
  const u = await currentUser();
  if (!u) redirect('/login');
  let crewId = u.crew_id;
  let viewingAs = false;
  if (u.role === 'admin') {
    const v = Number((await cookies()).get(VIEW_AS)?.value);
    if (!v) redirect('/admin/crews');
    crewId = v;
    viewingAs = true;
  }
  if (!crewId) redirect('/login?e=nocrew');
  const crew = (await sql`select * from crews where id = ${crewId}`)[0];
  if (!crew) redirect('/login?e=nocrew');
  return { user: u, crew, viewingAs };
}

export async function setViewAs(crewId: number | null) {
  const c = await cookies();
  if (crewId) c.set(VIEW_AS, String(crewId), { path: '/', httpOnly: true, sameSite: 'lax' });
  else c.delete(VIEW_AS);
}

export async function adminExists() {
  await ensureSchema();
  const r = await sql`select 1 from users where role = 'admin' limit 1`;
  return r.length > 0;
}
