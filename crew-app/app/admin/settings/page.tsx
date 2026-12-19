import { getSetting } from '@/lib/db';
import { notionEnabled } from '@/lib/notion';
import { googleEnabled } from '@/lib/gcal';
import { testMode } from '@/lib/sms';
import { fmtDateTime } from '@/lib/time';
import { syncNow } from '../../actions/admin';
import { saveBookingRules } from '../../actions/bookings';
import { setTestMode } from '../../actions/admin';
import { getRules } from '@/lib/booking';
import { vapidKeys } from '@/lib/push';
import PushToggle from '@/components/PushToggle';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const dynamic = 'force-dynamic';

function Status({ on, label, help }: { on: boolean; label: string; help: string }) {
  return (
    <div className="card row between">
      <div>
        <b>{label}</b>
        <div className="small muted">{help}</div>
      </div>
      <span className={`pill ${on ? 'green' : 'gray'}`}>{on ? 'Connected' : 'Not set up'}</span>
    </div>
  );
}

export default async function Settings({ searchParams }: { searchParams: Promise<{ sync?: string; welcome?: string; rules?: string }> }) {
  const sp = await searchParams;
  const last = await getSetting<any>('notion_last_sync');
  const rules = await getRules();
  const test = await testMode();
  const quo = !!(process.env.QUO_API_KEY && process.env.QUO_FROM_NUMBER);
  return (
    <div className="narrow" style={{ margin: '0 auto' }}>
      <h1>Settings</h1>
      {sp.welcome && <div className="flash ok">You’re in. Next: add your crews on the Crews page, then hit “Sync from Notion” below to pull in your clients and cleanings.</div>}
      {sp.sync === 'off' && <div className="flash warn">Notion isn’t connected yet (NOTION_TOKEN).</div>}
      {sp.sync && sp.sync !== 'off' && <div className="flash ok">Synced: {sp.sync}.</div>}

      {sp.rules && <div className="flash ok">Booking rules saved. The website’s open times use them right away.</div>}

      <h2>Online booking</h2>
      <form action={saveBookingRules} className="card">
        <label className="row" style={{ gap: '.4rem', marginBottom: '.8rem' }}>
          <input type="checkbox" name="enabled" defaultChecked={rules.enabled} style={{ width: 'auto' }} />
          <b>Take bookings on atxcleaningco.com</b>
        </label>
        <div className="field">
          <label>When an existing client books</label>
          <select name="existingMode" defaultValue={rules.existingMode}>
            <option value="request">Send it to their regular crew to accept</option>
            <option value="schedule">Put it straight on their regular crew’s calendar</option>
            <option value="approve">Hold it for my approval, like new clients</option>
          </select>
          <div className="hint">Clients are recognized by phone or email. New clients always wait for your approval.</div>
        </div>
        <div className="field">
          <label>Days you take bookings</label>
          <div className="row">
            {DAYS.map((d, i) => (
              <label key={d} className="row small" style={{ gap: '.25rem' }}>
                <input type="checkbox" name="days" value={i} defaultChecked={rules.days.includes(i)} style={{ width: 'auto' }} /> {d}
              </label>
            ))}
          </div>
        </div>
        <div className="grid2">
          <div className="field"><label>Earliest start</label><input type="time" name="firstStart" defaultValue={rules.firstStart} /></div>
          <div className="field"><label>Must finish by</label><input type="time" name="lastEnd" defaultValue={rules.lastEnd} /></div>
          <div className="field"><label>Travel buffer between jobs (min)</label><input type="number" name="bufferMin" min="0" step="5" defaultValue={rules.bufferMin} /></div>
          <div className="field"><label>Start times every (min)</label><input type="number" name="stepMin" min="15" step="15" defaultValue={rules.stepMin} /></div>
          <div className="field"><label>Minimum notice (hours)</label><input type="number" name="minNoticeHours" min="0" defaultValue={rules.minNoticeHours} /></div>
          <div className="field"><label>Book up to (days ahead)</label><input type="number" name="horizonDays" min="1" max="90" defaultValue={rules.horizonDays} /></div>
        </div>
        <div className="field">
          <label>Closed dates (holidays, days off)</label>
          <textarea name="closedDates" defaultValue={rules.closedDates.join('\n')} placeholder={'2026-12-24\n2026-12-25'} />
          <div className="hint">One date per line, as YYYY-MM-DD. To block part of a day, add a busy block on a crew’s calendar instead.</div>
        </div>
        <div className="field">
          <label>Default crew pay for online bookings (% of price, optional)</label>
          <input name="crewPayPct" inputMode="decimal" defaultValue={rules.crewPayPct ?? ''} placeholder="e.g. 55" />
        </div>
        <button>Save booking rules</button>
        <p className="hint">
          Open times come from each crew’s calendar: ATX jobs, requests waiting on them, bookings waiting on you, their own outside jobs,
          and their Google Calendar. Job length comes from the clean type, home size and add-ons.
        </p>
      </form>

      <h2>Notifications on this device</h2>
      <p className="small muted">Get your alerts (new bookings, crew replies) as a free push on this phone or computer. Crews turn theirs on from their Schedule page.</p>
      <PushToggle publicKey={(await vapidKeys()).publicKey} />

      <h2>Connections</h2>
      <Status on={notionEnabled()} label="Notion" help="Two-way sync with your Clients and Cleanings databases, every 5 minutes." />
      {notionEnabled() && (
        <div className="card">
          <div className="row between">
            <span className="small">
              Last sync: {last ? `${fmtDateTime(last.at)} (${last.clients} clients, ${last.jobs} cleanings changed${last.error ? `, ${last.error}` : ''})` : 'never'}
            </span>
            <form action={syncNow}><button className="small">Sync from Notion now</button></form>
          </div>
          <p className="hint">
            Match each crew to the name used in Notion’s “Cleaner” column on the Crews page first, so past cleans land on the right crew.
            A “Crew” column is added to your Notion Clients database for regular-crew assignments.
          </p>
        </div>
      )}
      <Status on={googleEnabled()} label="Google Calendar" help="One calendar per crew, shared with your Google account so you see them all in Google Calendar too." />
      <Status on={quo} label="Quo texting" help="Texts crews about new requests, texts clients suggested times, and texts you alerts." />
      <form action={setTestMode} className="card row between">
        <div>
          <b>Test mode: {test ? 'ON' : 'OFF'}</b>
          <div className="small muted">
            {test
              ? 'Every text goes to your own phone, labeled with who it was meant for. Nothing reaches crews or clients by text. Push notifications still go to crews who turned them on.'
              : 'Live: texts go to the real crews and clients.'}
          </div>
        </div>
        <input type="hidden" name="on" value={test ? 'false' : 'true'} />
        <button className={test ? '' : 'secondary'}>{test ? 'Go live' : 'Turn test mode on'}</button>
      </form>
    </div>
  );
}
