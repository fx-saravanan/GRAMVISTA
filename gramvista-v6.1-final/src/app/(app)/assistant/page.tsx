import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/permissions';
import { getAiStatus } from '@/lib/ai/settings';
import { PageHeader } from '@/components/ui';
import { AssistantChat } from '@/components/AssistantChat';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'AI planning assistant' };

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const status = await getAiStatus();
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 1000) : undefined;

  return (
    <>
      <PageHeader
        eyebrow="AI development planning assistant"
        title="Planning assistant"
        description="A conversational assistant grounded in the GRAMVISTA database. It explains village infrastructure, gaps, priority scores, population impact and budget scenarios — with record-level evidence and within your jurisdiction."
      />
      <AssistantChat
        initialQuestion={q}
        ai={{
          providerLabel: status.resolved.providerLabel,
          model: status.resolved.model,
          hasKey: status.resolved.hasKey,
          source: status.resolved.source,
        }}
        canConfigure={can(user.role, 'settings.ai')}
      />
    </>
  );
}
