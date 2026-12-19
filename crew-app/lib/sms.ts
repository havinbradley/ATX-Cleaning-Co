import 'server-only';
import { sql, getSetting } from './db';
import { pushToPhone } from './push';

/**
 * Texts go out through Quo (formerly OpenPhone).
 * TEST_MODE=true (the default) sends every text to ADMIN_PHONE instead of the real
 * recipient, with a prefix saying who it was meant for. Without a Quo key nothing is sent,
 * but every text is still logged on the Activity page.
 */
/** On/off switch in Settings. Until it's been flipped there, TEST_MODE (default true) decides. */
export async function testMode() {
  const v = await getSetting<boolean>('test_mode');
  if (typeof v === 'boolean') return v;
  return (process.env.TEST_MODE ?? 'true').toLowerCase() !== 'false';
}

function e164(phone: string) {
  const d = (phone || '').replace(/\D/g, '');
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith('1')) return `+${d}`;
  return d ? `+${d}` : '';
}

export async function sendText(to: string, body: string, label: string): Promise<{ ok: boolean; note: string }> {
  // Crews (and you) who turned on notifications in the app get a free push, even in test mode.
  let pushed = 0;
  try { pushed = await pushToPhone(to, body); } catch (e) { console.error('push', e); }
  let dest = e164(to);
  let content = body;
  const test = await testMode();
  if (test && label !== 'you') {
    dest = e164(process.env.ADMIN_PHONE || '');
    content = `[TEST, meant for ${label}]\n${body}`;
  }
  const key = process.env.QUO_API_KEY;
  const from = process.env.QUO_FROM_NUMBER;
  let ok = false;
  let note = '';
  if (!dest) note = 'no phone number';
  else if (!key || !from) note = 'Quo not connected yet, text not sent';
  else {
    try {
      const base = process.env.QUO_API_BASE || 'https://api.openphone.com/v1';
      const r = await fetch(`${base}/messages`, {
        method: 'POST',
        headers: { Authorization: key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, from, to: [dest] }),
      });
      ok = r.ok;
      note = r.ok ? 'sent' : `Quo error ${r.status}: ${(await r.text()).slice(0, 200)}`;
    } catch (e: any) {
      note = `Quo error: ${e.message}`;
    }
  }
  await sql`insert into activity (kind, message) values ('text',
    ${`Text to ${label}${test && label !== 'you' ? ' (test mode, sent to you)' : ''}: ${note}${pushed ? `. Push sent to ${pushed} device${pushed > 1 ? 's' : ''}` : ''}\n“${body}”`})`;
  return { ok, note };
}
