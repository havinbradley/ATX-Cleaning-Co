'use client';
import { useActionState } from 'react';
import { setupAction } from '../actions/auth';

export default function SetupForm() {
  const [state, action, pending] = useActionState(setupAction, null as any);
  return (
    <form action={action}>
      {state?.error && <div className="flash err">{state.error}</div>}
      <div className="field"><label>Your name</label><input name="name" required /></div>
      <div className="field"><label>Your phone (this is your login)</label><input name="phone" type="tel" required /></div>
      <div className="field"><label>Password</label><input name="password" type="password" minLength={8} required /></div>
      <button className="big" disabled={pending}>Create admin account</button>
    </form>
  );
}
