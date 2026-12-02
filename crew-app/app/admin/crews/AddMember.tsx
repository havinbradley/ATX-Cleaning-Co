'use client';
import { useActionState } from 'react';
import { addMember } from '../../actions/admin';

export default function AddMember({ crewId }: { crewId: number }) {
  const [state, action, pending] = useActionState(addMember, null as any);
  return (
    <form action={action} style={{ marginTop: '.75rem' }}>
      <input type="hidden" name="crew_id" value={crewId} />
      {state?.error && <div className="flash err">{state.error}</div>}
      {state?.ok && <div className="flash ok">{state.ok}</div>}
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: 2, minWidth: 120 }}><label className="small">Name</label><input name="name" required /></div>
        <div style={{ flex: 2, minWidth: 130 }}><label className="small">Phone (login)</label><input name="phone" type="tel" required /></div>
        <div style={{ flex: 1.5, minWidth: 110 }}><label className="small">Password</label><input name="password" required placeholder="e.g. 4 digits" /></div>
        <div style={{ flex: 1, minWidth: 100 }}><label className="small">Language</label>
          <select name="lang" defaultValue="es"><option value="es">Español</option><option value="en">English</option></select>
        </div>
        <button className="small" disabled={pending}>Add person</button>
      </div>
    </form>
  );
}
