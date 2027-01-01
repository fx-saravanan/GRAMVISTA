import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { LoginForm } from '@/components/LoginForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect('/dashboard');
  const showDemoAccounts =
    process.env.NODE_ENV !== 'production' || process.env.SHOW_DEMO_CREDENTIALS === 'true';
  return <LoginForm showDemoAccounts={showDemoAccounts} />;
}
