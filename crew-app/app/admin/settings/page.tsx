import { getSetting } from '@/lib/db';
import { notionEnabled } from '@/lib/notion';
import { googleEnabled } from '@/lib/gcal';
import { testMode } from '@/lib/sms';
import { fmtDateTime } from '@/lib/time';
import { syncNow } from '../../actions/admin';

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

export default async function Settings({ searchParams }: { searchParams: Promise<{ sync?: string; welcome?: string }> }) {
  const sp = await searchParams;
  const last = await getSetting<any>('notion_last_sync');
  const quo = !!(process.env.QUO_API_KEY && process.env.QUO_FROM_NUMBER);
  return (
    <div className="narrow" style={{ margin: '0 auto' }}>
      <h1>Settings</h1>
      {sp.welcome && <div className="flash ok">You’re in. Next: add your crews on the Crews page, then hit “Sync from Notion” below to pull in your clients and cleanings.</div>}
      {sp.sync === 'off' && <div className="flash warn">Notion isn’t connected yet (NOTION_TOKEN).</div>}
      {sp.sync && sp.sync !== 'off' && <div className="flash ok">Synced: {sp.sync}.</div>}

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
      <div className="card">
        <b>Test mode: {testMode() ? 'ON' : 'OFF'}</b>
        <div className="small muted">
          {testMode()
            ? 'Every text goes to your own phone (ADMIN_PHONE), labeled with who it was meant for. Nothing reaches crews or clients.'
            : 'Live: texts go to the real crews and clients.'}
        </div>
      </div>
    </div>
  );
}
