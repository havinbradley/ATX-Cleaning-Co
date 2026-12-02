import { requireCrew } from '@/lib/auth';
import { dict } from '@/lib/i18n';
import { todayKey } from '@/lib/time';
import { addPersonalAction } from '../../actions/crew';

export const dynamic = 'force-dynamic';

export default async function AddMine({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { user } = await requireCrew();
  const t = dict(user.lang);
  const { m } = await searchParams;
  return (
    <div>
      <h1>{t.addMine}</h1>
      {m === 'missing' && <div className="flash err">{t.title} / {t.date}</div>}
      <form action={addPersonalAction} className="card">
        <div className="field"><label>{t.title}</label><input name="title" placeholder={t.titleHint} required /></div>
        <div className="grid2" style={{ gridTemplateColumns: '1.3fr 1fr' }}>
          <div className="field"><label>{t.date}</label><input type="date" name="date" defaultValue={todayKey()} required /></div>
          <div className="field"><label>{t.time}</label><input type="time" name="time" defaultValue="09:00" step={900} required /></div>
        </div>
        <div className="field">
          <label>{t.hours}</label>
          <select name="hours" defaultValue="3">
            {[1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8].map((h) => <option key={h} value={h}>{h}</option>)}
          </select>
        </div>
        <div className="field">
          <label>{t.repeat}</label>
          <div className="choice">
            {(['none', 'weekly', 'biweekly', 'monthly'] as const).map((r) => (
              <label key={r}><input type="radio" name="repeat" value={r} defaultChecked={r === 'none'} /> {t[r]}</label>
            ))}
          </div>
        </div>
        <details className="field">
          <summary className="small">{t.address} / {t.notes} ({t.optional})</summary>
          <div className="field" style={{ marginTop: '.5rem' }}><label>{t.address}</label><input name="address" /></div>
          <div className="field"><label>{t.notes}</label><textarea name="notes" /></div>
        </details>
        <button className="big">{t.save}</button>
      </form>
    </div>
  );
}
