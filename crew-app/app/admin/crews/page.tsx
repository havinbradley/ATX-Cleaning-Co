import { sql } from '@/lib/db';
import { googleEnabled } from '@/lib/gcal';
import { addCrew, updateCrew, updateMember, viewAsCrew, sendLoginText, makeCrewCalendar } from '../../actions/admin';
import AddMember from './AddMember';

export const dynamic = 'force-dynamic';

const COLORS = ['#2563eb', '#c2410c', '#7c3aed', '#059669', '#db2777', '#0891b2'];

export default async function Crews() {
  const crews = await sql`select * from crews order by id`;
  const people = await sql`select * from users where role = 'crew' order by name`;
  const google = googleEnabled();
  return (
    <div>
      <h1>Crews</h1>
      <p className="muted small">
        Each crew gets its own calendar and sees only its own jobs plus open requests. Use <b>Try it as this crew</b> to click
        through exactly what they’ll see before you give them a login.
      </p>

      {crews.map((c) => (
        <div key={c.id} className="card" style={{ borderLeft: `6px solid ${c.color}` }}>
          <div className="row between">
            <h3 style={{ margin: 0 }}>{c.name}</h3>
            <form action={viewAsCrew}><input type="hidden" name="crew_id" value={c.id} /><button className="small">Try it as this crew →</button></form>
          </div>

          <details style={{ marginTop: '.6rem' }}>
            <summary className="small">Crew settings</summary>
            <form action={updateCrew} className="grid2" style={{ marginTop: '.6rem' }}>
              <input type="hidden" name="id" value={c.id} />
              <div><label className="small">Name</label><input name="name" defaultValue={c.name} /></div>
              <div><label className="small">Color</label><input name="color" type="color" defaultValue={c.color} style={{ height: 44 }} /></div>
              <div><label className="small">Name in Notion’s “Cleaner” column</label><input name="notion_name" defaultValue={c.notion_name || ''} /></div>
              <div><label className="small">Google Calendar ID</label><input name="google_calendar_id" defaultValue={c.google_calendar_id || ''} placeholder="created automatically" /></div>
              <div><button className="small secondary">Save crew</button></div>
            </form>
            {google && !c.google_calendar_id && (
              <form action={makeCrewCalendar} style={{ marginTop: '.5rem' }}>
                <input type="hidden" name="id" value={c.id} />
                <button className="small secondary">Create this crew’s Google Calendar</button>
              </form>
            )}
          </details>

          <h3 style={{ marginTop: '1rem' }} className="small">People</h3>
          {people.filter((p) => p.crew_id === c.id).length === 0 && <p className="small muted">No one yet.</p>}
          {people.filter((p) => p.crew_id === c.id).map((p) => (
            <div key={p.id} className="row between" style={{ borderTop: '1px solid var(--line)', padding: '.5rem 0' }}>
              <span><b>{p.name}</b> <span className="muted small">{p.phone} · {p.lang === 'es' ? 'Español' : 'English'}{!p.active && ' · disabled'}</span></span>
              <div className="row">
                <form action={sendLoginText}><input type="hidden" name="id" value={p.id} /><button className="small secondary">Text them the app link</button></form>
                <details>
                  <summary className="small">Edit</summary>
                  <form action={updateMember} className="stack" style={{ marginTop: '.4rem', minWidth: 220 }}>
                    <input type="hidden" name="id" value={p.id} />
                    <select name="crew_id" defaultValue={p.crew_id}>{crews.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                    <select name="lang" defaultValue={p.lang}><option value="es">Español</option><option value="en">English</option></select>
                    <input name="password" placeholder="New password (leave blank to keep)" />
                    <label className="row small" style={{ fontWeight: 500 }}><input type="checkbox" name="active" defaultChecked={p.active} style={{ width: 'auto' }} /> Can log in</label>
                    <button className="small">Save</button>
                  </form>
                </details>
              </div>
            </div>
          ))}
          <AddMember crewId={c.id} />
        </div>
      ))}

      <h2>Add a crew</h2>
      <form action={addCrew} className="card row" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: 2, minWidth: 160 }}><label className="small">Crew name</label><input name="name" placeholder="e.g. Helen" required /></div>
        <div style={{ flex: 2, minWidth: 160 }}><label className="small">Name in Notion “Cleaner” (if different)</label><input name="notion_name" /></div>
        <div><label className="small">Color</label><input name="color" type="color" defaultValue={COLORS[crews.length % COLORS.length]} style={{ height: 44, width: 60 }} /></div>
        <button>Add crew</button>
      </form>
      {!google && <p className="hint">Google Calendar isn’t connected yet, so crew calendars live in the app only. Once it’s connected, each crew gets a Google Calendar automatically.</p>}
    </div>
  );
}
