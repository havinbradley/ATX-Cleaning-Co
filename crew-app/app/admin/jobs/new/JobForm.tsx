'use client';
import { useEffect, useMemo, useState } from 'react';
import { checkBusy } from '../../../actions/busy';
import { CLEAN_TYPES } from '@/lib/constants';

type Client = { id: number; name: string; address: string | null; bedrooms: any; bathrooms: any; sqft: any; assigned_crew_id: number | null; notes: string | null; payment_pref: string | null };
type Crew = { id: number; name: string };


export default function JobForm({ clients, crews, action, defaultClient }: { clients: Client[]; crews: Crew[]; action: any; defaultClient?: number }) {
  const [clientId, setClientId] = useState<number>(defaultClient || 0);
  const client = useMemo(() => clients.find((c) => c.id === clientId), [clientId, clients]);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('09:00');
  const [hours, setHours] = useState(3);
  const [busy, setBusy] = useState<{ crewId: number; crew: string; busy: string[] }[]>([]);
  const regular = crews.find((c) => c.id === client?.assigned_crew_id);

  useEffect(() => {
    let live = true;
    if (date && time) checkBusy(date, time, hours).then((r) => live && setBusy(r));
    return () => { live = false; };
  }, [date, time, hours]);

  return (
    <form action={action} className="card">
      <div className="field">
        <label>Client</label>
        <select name="client_id" value={clientId} onChange={(e) => setClientId(Number(e.target.value))} required>
          <option value={0} disabled>Choose a client…</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {client && (
          <div className="hint">
            {[client.bedrooms && `${Number(client.bedrooms)} bd`, client.bathrooms && `${Number(client.bathrooms)} ba`, client.sqft && `${Number(client.sqft)} sq ft`].filter(Boolean).join(' · ') || 'No home size on file'}
            {client.payment_pref && ` · pays by ${client.payment_pref}`}
            {regular && <> · regular crew: <b>{regular.name}</b></>}
          </div>
        )}
      </div>
      <div className="field">
        <label>Address</label>
        <input name="address" key={clientId} defaultValue={client?.address || ''} placeholder="Defaults to the client's address" />
      </div>
      <div className="grid2">
        <div className="field"><label>Date</label><input type="date" name="date" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
        <div className="field"><label>Start time</label><input type="time" name="time" value={time} onChange={(e) => setTime(e.target.value)} required /></div>
        <div className="field"><label>Estimated hours</label><input type="number" step="0.5" min="0.5" name="hours" value={hours} onChange={(e) => setHours(Number(e.target.value))} /></div>
        <div className="field">
          <label>Clean type</label>
          <select name="clean_type" defaultValue="Basic">{CLEAN_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        </div>
      </div>
      <div className="field">
        <label>Add-ons / notes for the crew</label>
        <textarea name="addons" placeholder="Inside fridge, oven, 2 dogs, lockbox code…" />
      </div>
      <div className="grid2">
        <div className="field"><label>Price to client ($)</label><input name="price" inputMode="decimal" /></div>
        <div className="field">
          <label>Crew pay ($)</label>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input name="pay_min" inputMode="decimal" placeholder="min or exact" />
            <span>–</span>
            <input name="pay_max" inputMode="decimal" placeholder="max (optional)" />
          </div>
        </div>
      </div>
      <div className="field">
        <label>Send request to</label>
        <select name="offer_to" defaultValue="auto">
          <option value="auto">{regular ? `${regular.name} only (their regular)` : 'All crews (no regular crew set)'}</option>
          <option value="all">All crews, first to accept gets it</option>
          {crews.map((c) => <option key={c.id} value={c.id}>{c.name} only</option>)}
        </select>
      </div>
      {busy.length > 0 && (
        <div className="field small">
          {busy.map((b) => (
            <div key={b.crewId} className={b.busy.length ? 'flash warn' : 'flash ok'} style={{ marginBottom: '.4rem', padding: '.5rem .75rem' }}>
              <b>{b.crew}:</b> {b.busy.length ? `already has ${b.busy.join('; ')}` : 'free then'}
            </div>
          ))}
        </div>
      )}
      <button className="big">Send request</button>
      <p className="hint">The crew gets a text to open the app. They accept it or suggest other times, and you’ll get a text either way.</p>
    </form>
  );
}
