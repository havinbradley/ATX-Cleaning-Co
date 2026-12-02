import { redirect } from 'next/navigation';
import { adminExists } from '@/lib/auth';
import SetupForm from './SetupForm';

export const dynamic = 'force-dynamic';

export default async function Setup() {
  if (await adminExists()) redirect('/login');
  return (
    <div className="login">
      <img src="/logo.png" alt="ATX Cleaning Co" />
      <div className="card">
        <h1>First-time setup</h1>
        <p className="muted small">This page only works once. It creates the admin login.</p>
        <SetupForm />
      </div>
    </div>
  );
}
