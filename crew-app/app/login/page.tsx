import { redirect } from 'next/navigation';
import { adminExists } from '@/lib/auth';
import LoginForm from './LoginForm';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  if (!(await adminExists())) redirect('/setup');
  const { e } = await searchParams;
  return (
    <div className="login">
      <img src="/logo.png" alt="ATX Cleaning Co" />
      {e === 'nocrew' && <div className="flash warn">Your login isn’t on a crew yet. Ask Havin to add you.</div>}
      <div className="card"><LoginForm /></div>
    </div>
  );
}
