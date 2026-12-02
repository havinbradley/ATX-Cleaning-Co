'use server';
import { redirect } from 'next/navigation';
import { requireCrew } from '@/lib/auth';
import { acceptJob, suggestTimes, startJob, finishJob, addPersonalEvent, deletePersonalEvent } from '@/lib/jobs';
import { fromLocal, Repeat } from '@/lib/time';

export async function acceptAction(form: FormData) {
  const { crew } = await requireCrew();
  const id = Number(form.get('id'));
  const ok = await acceptJob(id, crew.id);
  redirect(`/crew/jobs/${id}?m=${ok ? 'accepted' : 'taken'}`);
}

export async function suggestAction(form: FormData) {
  const { crew } = await requireCrew();
  const id = Number(form.get('id'));
  const dates = form.getAll('date').map(String);
  const times = form.getAll('time').map(String);
  const slots = dates.map((d, i) => (d && times[i] ? fromLocal(d, times[i]) : null)).filter(Boolean) as Date[];
  if (!slots.length) redirect(`/crew/jobs/${id}?m=noslots`);
  const note = String(form.get('note') || '').trim() || null;
  const ok = await suggestTimes(id, crew.id, slots, note);
  redirect(`/crew/jobs/${id}?m=${ok ? 'sent' : 'taken'}`);
}

export async function startAction(form: FormData) {
  const { crew } = await requireCrew();
  const id = Number(form.get('id'));
  await startJob(id, crew.id);
  redirect(`/crew/jobs/${id}`);
}

export async function finishAction(form: FormData) {
  const { crew } = await requireCrew();
  const id = Number(form.get('id'));
  const ok = await finishJob(id, crew.id);
  redirect(`/crew/jobs/${id}${ok ? '?m=finished' : ''}`);
}

export async function addPersonalAction(form: FormData) {
  const { crew, user } = await requireCrew();
  const date = String(form.get('date') || '');
  const time = String(form.get('time') || '09:00');
  const title = String(form.get('title') || '').trim();
  if (!date || !title) redirect('/crew/add?m=missing');
  await addPersonalEvent(crew.id, user.id, {
    title,
    starts_at: fromLocal(date, time),
    duration_min: Math.round(Number(form.get('hours') || 2) * 60),
    repeat: (String(form.get('repeat') || 'none') as Repeat),
    address: String(form.get('address') || '').trim() || null,
    notes: String(form.get('notes') || '').trim() || null,
  });
  redirect(`/crew?week=${date}&m=added`);
}

export async function deletePersonalAction(form: FormData) {
  const { crew } = await requireCrew();
  await deletePersonalEvent(Number(form.get('id')), crew.id);
  redirect('/crew?m=deleted');
}
