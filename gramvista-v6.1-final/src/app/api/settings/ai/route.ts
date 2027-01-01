import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { saveAiSettings, type SaveAiInput } from '@/lib/ai/settings';
import type { ProviderId } from '@/lib/ai/providers';

// PUT /api/settings/ai  { activeProvider, provider, model, baseUrl?, apiKey?, clearKey? }
export async function PUT(req: Request) {
  const { user, response } = await requireUser('settings.ai');
  if (!user) return response;
  const body = await readJson<SaveAiInput>(req);
  if (!body) return fail('Invalid request body.', 400);
  try {
    const res = await saveAiSettings(
      {
        activeProvider: (body.activeProvider ?? null) as ProviderId | null,
        provider: body.provider as ProviderId,
        model: body.model ?? '',
        baseUrl: body.baseUrl ?? null,
        apiKey: body.apiKey ?? null,
        clearKey: Boolean(body.clearKey),
      },
      user,
    );
    if (!res.ok) return fail(res.error, 400);
    return ok({ ok: true, message: res.message });
  } catch (e) {
    return serverError(e, 'Could not save AI settings.');
  }
}
