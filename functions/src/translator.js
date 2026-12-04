import { logger } from 'firebase-functions';
import { buildReviewPrompt, buildTranslationPrompt, coerceTranslation, heuristicTranslate, TRANSLATION_SCHEMA } from './shared/translator-core.js';

const JSON_CONTRACT =
  '\n\nReturn ONLY valid JSON matching these keys: {"headline": string, "bullets": [string, string, string], "detailedBreakdown": string[], "headlineAr": string, "bulletsAr": [string, string, string], "detailedBreakdownAr": string[], "impact": "feature"|"fix"|"improvement"|"security"|"maintenance", "area": string, "risk": "low"|"medium"|"high"}.';

function extractJson(text) {
  const cleaned = String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

async function callGemini(prompt, { apiKey, model, temperature = 0.3 }) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature, responseMimeType: 'application/json', responseSchema: TRANSLATION_SCHEMA },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`Gemini responded ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
  if (!text) throw new Error(`Empty Gemini response (finishReason=${data.candidates?.[0]?.finishReason})`);
  return extractJson(text);
}

async function callOpenAICompatible(prompt, { apiKey, model, endpointUrl, temperature = 0.3 }) {
  const url = (endpointUrl || 'https://api.openai.com/v1/chat/completions').trim();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: model || 'gpt-4o-mini',
      temperature,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are DevBrief. Respond strictly with valid JSON matching the requested schema.' },
        { role: 'user', content: `${prompt}${JSON_CONTRACT}` },
      ],
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`OpenAI-compatible API responded ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('Empty response from custom AI provider');
  return extractJson(text);
}

async function callAnthropic(prompt, { apiKey, model, temperature = 0.3 }) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: model || 'claude-3-5-haiku-latest',
      max_tokens: 4096,
      temperature,
      messages: [{ role: 'user', content: `${prompt}${JSON_CONTRACT}` }],
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`Anthropic API responded ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text = (data.content || []).map((c) => c.text || '').join('');
  if (!text) throw new Error('Empty response from Anthropic');
  return extractJson(text);
}

async function runWithProvider(prompt, providerCfg, temperature) {
  const { provider, apiKey, model, endpointUrl } = providerCfg;
  if (provider === 'gemini') return callGemini(prompt, { apiKey, model: model || 'gemini-2.5-flash', temperature });
  if (provider === 'anthropic') return callAnthropic(prompt, { apiKey, model, temperature });
  if (provider === 'openai' || provider === 'custom') {
    return callOpenAICompatible(prompt, { apiKey, model, endpointUrl, temperature });
  }
  throw new Error(`Unsupported AI provider: ${provider}`);
}

async function translateAndReview(change, providerCfg, defaultModel) {
  const rawDraft = await runWithProvider(buildTranslationPrompt(change), providerCfg, 0.3);
  const draft = coerceTranslation(rawDraft, change);
  const usedModel = providerCfg.model || defaultModel;
  try {
    const reviewedRaw = await runWithProvider(buildReviewPrompt(rawDraft, change), providerCfg, 0.2);
    return {
      ...coerceTranslation(reviewedRaw, change),
      model: usedModel,
      provider: providerCfg.provider,
      reviewed: true,
    };
  } catch (reviewErr) {
    logger.warn('AI review pass skipped, using first-pass translation', { provider: providerCfg.provider, error: reviewErr.message });
    return { ...draft, model: usedModel, provider: providerCfg.provider };
  }
}

/**
 * Translates a normalized change into an owner-friendly summary (with a second AI review pass).
 * Uses the workspace's custom AI key/provider if configured, otherwise falls back to the default
 * DevSync Gemini AI, and finally to the offline heuristic translator if no AI is available.
 */
export async function translateChange(change, { apiKey, model, customAi = null }) {
  const hasCustom = Boolean(customAi?.provider && customAi.provider !== 'default' && customAi?.apiKey?.trim());
  if (hasCustom) {
    try {
      const cfg = {
        provider: customAi.provider,
        apiKey: customAi.apiKey.trim(),
        model: customAi.model?.trim() || '',
        endpointUrl: customAi.endpointUrl?.trim() || '',
      };
      return await translateAndReview(change, cfg, cfg.provider);
    } catch (customErr) {
      logger.warn('Custom AI translation failed, falling back to default AI', { provider: customAi.provider, error: customErr.message });
    }
  }

  if (!apiKey || apiKey === 'disabled') return heuristicTranslate(change);
  try {
    return await translateAndReview(change, { provider: 'gemini', apiKey, model }, model);
  } catch (err) {
    logger.warn('Default AI translation failed, using heuristic fallback', { error: err.message });
    return heuristicTranslate(change);
  }
}
