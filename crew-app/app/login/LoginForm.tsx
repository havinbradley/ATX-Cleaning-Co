'use client';
import { useActionState } from 'react';
import { loginAction } from '../actions/auth';

export default function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, null as any);
  return (
    <form action={action}>
      {state?.error && <div className="flash err">{state.error}</div>}
      <div className="field">
        <label htmlFor="phone">Phone number / Teléfono</label>
        <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required />
      </div>
      <div className="field">
        <label htmlFor="password">Password / Contraseña</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <button className="big" disabled={pending}>{pending ? '…' : 'Log in / Entrar'}</button>
    </form>
  );
}
