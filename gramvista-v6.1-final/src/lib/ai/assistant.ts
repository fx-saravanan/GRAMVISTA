import { chatCompletion, AiProviderError, type ChatMessage } from '@/lib/ai/providers';
import { resolveAi } from '@/lib/ai/settings';
import { retrieveContext, type EvidenceRef } from '@/lib/ai/retrieval';
import type { SessionUser } from '@/lib/auth/session';
import type { GeoFilter } from '@/lib/auth/scope';
import { logAudit } from '@/lib/services/audit';

export interface AssistantReply {
  mode: 'ai' | 'rules' | 'error';
  provider: string | null;
  providerLabel: string | null;
  model: string | null;
  answer: string;
  evidence: EvidenceRef[];
  notes: string[];
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export const ASSISTANT_SYSTEM_PROMPT = `You are GRAMVISTA, a development planning assistant for rural development officials in India.

You receive a DATA CONTEXT block retrieved from the GRAMVISTA database, followed by the officer's QUESTION. Follow these rules strictly:
1. Answer ONLY from the DATA CONTEXT. Never invent or estimate numbers, names, costs, schemes or locations that are not in the context.
2. If the context does not contain the answer, reply: "The current records do not contain this information." Then say what additional record or survey would be needed.
3. Cite the record you rely on: village name and code (for example Kottaram, KKD-V01), category, gap priority score, proposal code.
4. Priority scores come from a deterministic weighted engine. Do not change or recalculate them. You may explain the factor contributions shown in the context.
5. Distinguish verified gaps from unverified categories (data gaps). Never describe an unverified category as a confirmed deficiency.
6. Development proposals are recommendations for human review. You never approve, reject or commit funds. Budget scenarios are simulations, not funding decisions.
7. Data is a synthetic demonstration dataset. Do not present it as official or verified government statistics.
8. Be concise and practical: short paragraphs and bullet lists. Use Indian units (lakh, crore) where helpful.`;

function rulesHeader(reason: string): string {
  return `> ${reason}\n\n`;
}

export async function askAssistant(question: string, user: SessionUser, history: ChatTurn[] = [], geo?: GeoFilter): Promise<AssistantReply> {
  const q = (question ?? '').trim();
  if (q.length < 3) {
    return { mode: 'rules', provider: null, providerLabel: null, model: null, answer: 'Please type a question about a village, its infrastructure gaps, priorities, proposals or budget scenarios.', evidence: [], notes: [] };
  }
  const safeQ = q.slice(0, 1000);
  const retrieval = await retrieveContext(user, safeQ, geo);
  const ai = await resolveAi();
  const evidence = retrieval.evidence;
  const notes: string[] = [];
  notes.push('Answers are limited to records inside your jurisdiction. All figures come from the synthetic demonstration dataset.');
  if (retrieval.meta.categories.length > 0) notes.push(`Detected category focus: ${retrieval.meta.categories.join(', ')}.`);
  if (retrieval.meta.villageIds.length > 0) notes.push(`Detected village focus: record ids ${retrieval.meta.villageIds.join(', ')}.`);

  let reply: AssistantReply;

  if (ai.provider && ai.apiKey) {
    const messages: ChatMessage[] = [{ role: 'system', content: ASSISTANT_SYSTEM_PROMPT }];
    for (const h of history.slice(-6)) {
      if ((h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim()) {
        messages.push({ role: h.role, content: h.content.slice(0, 2500) });
      }
    }
    messages.push({
      role: 'user',
      content: `DATA CONTEXT (retrieved from the GRAMVISTA database):\n\n${retrieval.contextText}\n\n---\nQUESTION: ${safeQ}`,
    });
    try {
      const res = await chatCompletion({
        provider: ai.provider,
        apiKey: ai.apiKey,
        model: ai.model ?? '',
        baseUrl: ai.baseUrl,
        messages,
        maxTokens: 1400,
        temperature: 0.15,
      });
      reply = {
        mode: 'ai',
        provider: ai.provider,
        providerLabel: ai.providerLabel,
        model: res.model,
        answer: res.text,
        evidence,
        notes: [...notes, `AI provider: ${ai.providerLabel} (${res.model}); key source: ${ai.source}.`],
      };
    } catch (e) {
      const msg = e instanceof AiProviderError ? e.message : e instanceof Error ? e.message : String(e);
      reply = {
        mode: 'error',
        provider: ai.provider,
        providerLabel: ai.providerLabel,
        model: ai.model,
        answer:
          `**The AI request to ${ai.providerLabel} (${ai.model}) failed.** ${msg}\n\nNo AI answer was generated. Below is the deterministic briefing built directly from the database records instead.\n\n` +
          retrieval.contextText,
        evidence,
        notes: [...notes, 'AI call failed. The briefing is rules-based and grounded only in database records.'],
      };
    }
  } else {
    reply = {
      mode: 'rules',
      provider: null,
      providerLabel: null,
      model: null,
      answer:
        rulesHeader('No AI provider is configured. This is a rules-based database briefing, not an AI-generated answer. A Super Administrator can add a provider key in Settings → AI assistant.') +
        retrieval.contextText,
      evidence,
      notes: [...notes, 'No AI provider is configured (no key saved in the database and no provider environment variable set).'],
    };
  }

  await logAudit(
    user,
    'ai.chat',
    'assistant',
    null,
    `Assistant question (${reply.mode} mode${reply.model ? `, ${reply.model}` : ''}): "${safeQ.slice(0, 160)}"`,
    { mode: reply.mode, provider: reply.provider, model: reply.model, evidenceCount: evidence.length, questionLength: safeQ.length },
  );

  return reply;
}
