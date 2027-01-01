import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { askAssistant, type ChatTurn } from '@/lib/ai/assistant';
import { resolveGeoFilter } from '@/lib/geo-scope';

// POST /api/assistant/chat  { question, history?: [{role, content}] }
// The geographic context is read from the URL query (gdistrict, gblock, ...).
export async function POST(req: Request) {
  const { user, response } = await requireUser('dashboard.view');
  if (!user) return response;
  const body = await readJson<{ question?: string; history?: ChatTurn[] }>(req);
  if (!body || typeof body.question !== 'string') return fail('A question is required.', 400);
  if (body.question.length > 2000) return fail('Question is too long. Keep it under 2000 characters.', 400);
  const history: ChatTurn[] = Array.isArray(body.history)
    ? body.history
        .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
        .slice(-6)
        .map((h) => ({ role: h.role, content: h.content.slice(0, 2500) }))
    : [];
  try {
    const url = new URL(req.url);
    const geo = await resolveGeoFilter(user, {
      gdistrict: url.searchParams.get('gdistrict') ?? undefined,
      gblock: url.searchParams.get('gblock') ?? undefined,
      gpanchayat: url.searchParams.get('gpanchayat') ?? undefined,
      gvillage: url.searchParams.get('gvillage') ?? undefined,
      ghab: url.searchParams.get('ghab') ?? undefined,
    });
    const reply = await askAssistant(body.question, user, history, geo);
    return ok(reply);
  } catch (e) {
    return serverError(e, 'The assistant could not answer the question.');
  }
}
