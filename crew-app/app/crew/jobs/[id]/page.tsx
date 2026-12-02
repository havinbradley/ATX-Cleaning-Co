import { notFound } from 'next/navigation';
import { requireCrew } from '@/lib/auth';
import { sql } from '@/lib/db';
import { dict } from '@/lib/i18n';
import { getJob, homeSize, payText } from '@/lib/jobs';
import { fmtDateTime, fmtDuration, toLocal } from '@/lib/time';
import { acceptAction, suggestAction, startAction, finishAction } from '../../../actions/crew';
import { Timer, SuggestForm, DoneButton, PhotoUpload } from './parts';

export const dynamic = 'force-dynamic';

export default async function CrewJob({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  const { user, crew } = await requireCrew();
  const t = dict(user.lang);
  const id = Number((await params).id);
  const { m } = await searchParams;
  const j = await getJob(id);
  const isOpen = j && ['requested', 'suggested'].includes(j.status) && (!j.offered_to_crew_id || j.offered_to_crew_id === crew.id);
  if (!j || (j.crew_id !== crew.id && !isOpen)) {
    if (m === 'taken') return <div className="flash warn">{t.taken}</div>;
    notFound();
  }
  const mine = j.crew_id === crew.id;
  const iSuggested = isOpen && (await sql`select 1 from job_suggestions where job_id = ${id} and crew_id = ${crew.id}`).length > 0;
  const photos = mine ? await sql`select id from photos where job_id = ${id} order by id` : [];
  const msg: Record<string, [string, string]> = {
    accepted: [t.accepted, 'ok'], sent: [t.sent, 'ok'], taken: [t.taken, 'warn'], finished: [t.finished, 'ok'],
  };

  return (
    <div>
      {m && msg[m] && <div className={`flash ${msg[m][1]}`}>{msg[m][0]}</div>}
      <h1 style={{ marginBottom: '.2rem' }}>{fmtDateTime(j.starts_at, user.lang)}</h1>
      <p className="muted" style={{ marginTop: 0 }}>{t.length} {fmtDuration(j.duration_min, user.lang)}{j.clean_type ? ` · ${j.clean_type}` : ''}</p>

      <div className="card detail">
        <dl style={{ margin: 0 }}>
          {mine && j.client_name && <><dt>Client</dt><dd>{j.client_name}</dd></>}
          <dt>{t.home}</dt><dd>{homeSize(j) || '—'}</dd>
          <dt>{t.address}</dt>
          <dd>{j.address ? <a href={`https://maps.google.com/?q=${encodeURIComponent(j.address)}`} target="_blank">{j.address}</a> : '—'}</dd>
          {j.addons && <><dt>{t.addons}</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{j.addons}</dd></>}
          {payText(j) && <><dt>{t.pay}</dt><dd style={{ fontSize: '1.3rem', fontWeight: 700 }}>{payText(j)}</dd></>}
        </dl>
      </div>

      {isOpen && !iSuggested && (
        <div className="stack" style={{ marginTop: '1rem' }}>
          <form action={acceptAction}>
            <input type="hidden" name="id" value={id} />
            <button className="big">✓ {t.accept}</button>
          </form>
          <details className="card">
            <summary style={{ fontWeight: 600 }}>{t.cantDo} {t.suggest}</summary>
            <div style={{ marginTop: '.75rem' }}>
              <SuggestForm id={id} action={suggestAction} defaultDate={toLocal(j.starts_at).date}
                labels={{ date: t.date, time: t.time, addTime: t.addTime, note: t.note, sendTimes: t.sendTimes }} />
            </div>
          </details>
        </div>
      )}
      {isOpen && iSuggested && (
        <div className="stack" style={{ marginTop: '1rem' }}>
          <div className="flash warn">{t.timesSuggested}</div>
          <form action={acceptAction}>
            <input type="hidden" name="id" value={id} />
            <button className="big secondary">✓ {t.accept} ({fmtDateTime(j.starts_at, user.lang)})</button>
          </form>
        </div>
      )}

      {mine && j.status === 'scheduled' && (
        <form action={startAction} style={{ marginTop: '1rem' }}>
          <input type="hidden" name="id" value={id} />
          <button className="big">▶ {t.start}</button>
        </form>
      )}

      {mine && j.status === 'in_progress' && (
        <div className="card stack" style={{ marginTop: '1rem' }}>
          <div className="small muted" style={{ textAlign: 'center' }}>{t.timer}</div>
          <Timer since={new Date(j.started_at).toISOString()} />
          <DoneButton id={id} action={finishAction} label={t.done} confirmLabel={t.confirmDone} />
        </div>
      )}

      {mine && j.status === 'completed' && j.hours && (
        <div className="flash ok" style={{ marginTop: '1rem' }}>✓ {t.completed} · {t.took} {fmtDuration(Number(j.hours) * 60, user.lang)}</div>
      )}

      {mine && ['in_progress', 'completed'].includes(j.status) && (
        <div style={{ marginTop: '1rem' }}>
          <h2>{t.photos}</h2>
          {photos.length > 0 && (
            <div className="photos" style={{ marginBottom: '.75rem' }}>
              {photos.map((p) => <img key={p.id} src={`/api/photos/${p.id}`} alt="" />)}
            </div>
          )}
          <PhotoUpload id={id} label={t.addPhotos} uploading={t.uploading} />
        </div>
      )}
    </div>
  );
}
