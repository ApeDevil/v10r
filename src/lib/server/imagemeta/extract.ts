/**
 * Vision extraction — the AI fill. Resolves a vision-capable provider (never Groq),
 * sends the stored (already-stripped) image to generateText with a Valibot-constrained
 * Output.object, and returns a typed proposal + telemetry. Never throws to the caller:
 * every failure mode collapses into a typed { ok: false, reason } envelope so the manual
 * form keeps working.
 */

import { generateText, jsonSchema, Output } from 'ai';
import * as v from 'valibot';
import {
	analysisIsEmpty,
	CONFIDENCE_TIERS,
	IMAGE_CATEGORIES,
	type ImageAnalysis,
	imageAnalysisSchema,
} from '#lib/schemas/image-metadata.ts';
import { estimateTextTokens, reportedUsage, reserveTokens } from '#lib/server/ai/budget.ts';
import { IMAGE_INPUT_TOKEN_ESTIMATE, MAX_TOKENS } from '#lib/server/ai/config.ts';
import { getVisionProvider, type ProviderRegistry } from '#lib/server/ai/index.ts';
import { estimateCost } from '#lib/server/ai/pricing.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { getImagemetaBytes } from '#lib/server/store/image.ts';
import type { ExtractFailureReason, ExtractResult } from './types';

/**
 * Gemini "thinking" token count, read defensively from provider metadata. The shape is
 * provider-specific and untyped (only @ai-sdk/google emits `thoughtsTokenCount`), so narrow
 * rather than cast; null when the provider doesn't report it (e.g. OpenAI).
 */
function readThoughtsTokens(meta: unknown): number | null {
	const google = (meta as { google?: { usageMetadata?: { thoughtsTokenCount?: unknown } } } | undefined)?.google;
	const value = google?.usageMetadata?.thoughtsTokenCount;
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

const SYSTEM = `You extract metadata from a single image to pre-fill a form that a human will review and approve.

Fill these fields using ONLY what is visibly present in the image:
- title: short and specific (max ~8 words). null if you truly cannot tell.
- caption: 1-2 plain sentences describing what is shown. null if unsure.
- altText: concise accessibility alt text (max ~125 chars) for screen-reader users. null only if the image is unreadable.
- keywords: 3-8 short lowercase tags. Empty array if none apply.
- category: exactly one of photo, illustration, screenshot, diagram, document, other. null if unclear.
- confidence: for EACH field above, report your confidence as high, medium, or low.

Rules: describe only what you can actually see. Never invent names, brands, places, or text you cannot read. If the image is blank, corrupt, or unreadable, return null for every content field, an empty keywords array, and low confidence everywhere.`;

const USER_PROMPT = 'Analyse this image and fill out the metadata form.';

/**
 * The reservation for one analysis: system and user prompt, the image, and every output token
 * (thinking included: Gemini reports thinking inside `outputTokens`, which settles it).
 */
const VISION_TOKEN_ESTIMATE = estimateTextTokens(SYSTEM + USER_PROMPT) + IMAGE_INPUT_TOKEN_ESTIMATE + MAX_TOKENS;

// The AI SDK's Output.object wants an SDK Schema (jsonSchema), not a Valibot schema directly.
// This mirrors imageAnalysisSchema; the model output is still re-validated against the
// canonical Valibot schema below, so any drift between the two surfaces as model_refused.
const analysisJsonSchema = jsonSchema<ImageAnalysis>({
	type: 'object',
	additionalProperties: false,
	required: ['title', 'caption', 'altText', 'keywords', 'category', 'confidence'],
	properties: {
		title: { type: ['string', 'null'], description: 'Short, specific title (max ~8 words). null if unknown.' },
		caption: { type: ['string', 'null'], description: '1-2 sentence description. null if unsure.' },
		altText: { type: ['string', 'null'], description: 'Accessibility alt text (max ~125 chars). null if unreadable.' },
		keywords: { type: 'array', items: { type: 'string' }, description: '3-8 lowercase tags; empty array if none.' },
		category: { type: ['string', 'null'], enum: [...IMAGE_CATEGORIES, null] },
		confidence: {
			type: 'object',
			additionalProperties: false,
			required: ['title', 'caption', 'altText', 'keywords', 'category'],
			properties: {
				title: { type: 'string', enum: [...CONFIDENCE_TIERS] },
				caption: { type: 'string', enum: [...CONFIDENCE_TIERS] },
				altText: { type: 'string', enum: [...CONFIDENCE_TIERS] },
				keywords: { type: 'string', enum: [...CONFIDENCE_TIERS] },
				category: { type: 'string', enum: [...CONFIDENCE_TIERS] },
			},
		},
	},
});

export async function extractImageMetadata(
	userId: string,
	storageKey: string,
	registry: ProviderRegistry,
): Promise<ExtractResult> {

	const provider = getVisionProvider(registry, userId);
	const model = provider?.getInstance() ?? null;
	if (!provider || !model) {
		return { ok: false, reason: 'no_provider', message: 'No vision-capable AI provider is connected.' };
	}

	let bytes: Uint8Array;
	try {
		bytes = await getImagemetaBytes(storageKey);
	} catch (err) {
		return { ok: false, reason: 'error', message: err instanceof Error ? err.message : 'Could not read the image.' };
	}

	// Reserved before the call (prompt, image and every output token), settled to the reported
	// usage after it. One provider call per reservation (`maxRetries: 0`); a call that fails keeps
	// its estimate, since the provider may have billed it. Optional work: refused, not admitted
	// on this instance's own count, when the shared budget cannot be read.
	const admission = await reserveTokens(userId, VISION_TOKEN_ESTIMATE, { optional: true });
	if (!admission.admitted) {
		return { ok: false, reason: 'budget', message: admission.decision.reason };
	}

	const start = performance.now();
	try {
		const result = await generateText({
			model,
			instructions: SYSTEM,
			maxOutputTokens: MAX_TOKENS,
			maxRetries: 0,
			abortSignal: AbortSignal.timeout(30_000),
			output: Output.object({ schema: analysisJsonSchema }),
			messages: [
				{
					role: 'user',
					content: [
						{ type: 'text', text: USER_PROMPT },
						{ type: 'image', image: bytes, mediaType: 'image/webp' },
					],
				},
			],
		});
		await admission.reservation.settle(reportedUsage(result.usage));

		// Re-validate the model output against the canonical schema (single source of truth).
		const parsed = v.safeParse(imageAnalysisSchema, result.output);
		if (!parsed.success) {
			return {
				ok: false,
				reason: 'model_refused',
				message: 'The AI returned malformed metadata. Fill the form manually.',
			};
		}
		const analysis = parsed.output;
		const inputTokens = result.usage?.inputTokens ?? null;
		const outputTokens = result.usage?.outputTokens ?? null;
		const reasoningTokens = readThoughtsTokens(result.finalStep.providerMetadata);

		// A structurally-valid all-null object means the model could not read the image.
		if (analysisIsEmpty(analysis)) {
			return {
				ok: false,
				reason: 'model_refused',
				message: 'The AI could not read this image. Fill the form manually.',
			};
		}

		return {
			ok: true,
			analysis,
			providerId: provider.id,
			modelId: provider.modelId,
			inputTokens,
			outputTokens,
			reasoningTokens,
			durationMs: Math.round(performance.now() - start),
			cost: estimateCost(provider.modelId, { inputTokens, outputTokens, reasoningTokens }),
		};
	} catch (err) {
		// The provider's text decides timeout vs error and is never returned: it can echo a credential.
		const raw = err instanceof Error ? err.message : '';
		const reason: ExtractFailureReason = /timeout|abort/i.test(raw) ? 'timeout' : 'error';
		console.error(`[vision] analysis failed ${describeFailure(err)}`);
		return {
			ok: false,
			reason,
			message: reason === 'timeout' ? 'Vision analysis timed out.' : 'Vision analysis failed.',
		};
	}
}
