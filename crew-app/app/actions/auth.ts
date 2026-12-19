'use server';
import { redirect } from 'next/navigation';
import { login, logout, adminExists, hashPassword, normalizePhone, currentUser } from '@/lib/auth';
import { sql } from '@/lib/db';

export async function loginAction(_: any, form: FormData) {
  const u = await login(String(form.get('phone') || ''), String(form.get('password') || ''));
  if (!u) return { error: 'Wrong phone number or password. / Teléfono o contraseña incorrectos.' };
  redirect(u.role === 'admin' ? '/admin' : '/crew');
}

export async function logoutAction() {
  await logout();
  redirect('/login');
}

export async function setupAction(_: any, form: FormData) {
  if (await adminExists()) redirect('/login');
  const name = String(form.get('name') || '').trim();
  const phone = normalizePhone(String(form.get('phone') || ''));
  const pw = String(form.get('password') || '');
  if (!name || phone.length < 10 || pw.length < 8) return { error: 'Enter your name, a 10-digit phone and a password of 8+ characters.' };
  await sql`insert into users (name, phone, password_hash, role) values (${name}, ${phone}, ${await hashPassword(pw)}, 'admin')`;
  await login(phone, pw);
  redirect('/admin/settings?welcome=1');
}

export async function toggleLang() {
  const u = await currentUser();
  if (!u) redirect('/login');
  await sql`update users set lang = ${u.lang === 'es' ? 'en' : 'es'} where id = ${u.id}`;
  redirect('/crew');
}
