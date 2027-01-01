import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { testProvider } from '@/lib/ai/settings';
import { PROVIDER_IDS, type ProviderId } from '@/lib/ai/providers';

// POST /api/settings/ai/test  { provider }
export async function POST(req: Request) {
  const { user, response } = await requireUser('settings.ai');
  if (!user) return response;
  const body = await readJson<{ provider?: string }>(req);
  const provider = body?.provider as ProviderId | undefined;
  if (!provider || !PROVIDER_IDS.includes(provider)) return fail('Unknown provider.', 400);
  try {
    const res = await testProvider(provider, user);
    return ok({ ok: res.ok, message: res.message });
  } catch (e) {
    return serverError(e, 'Could not test the provider connection.');
  }
}
