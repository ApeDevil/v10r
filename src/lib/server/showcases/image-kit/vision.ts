/**
 * Merged vision call — metadata + a crop hint in ONE generateText pass (image
 * tokens paid once). Modeled on imagemeta/extract.ts: resolves a vision provider
 * (never Groq), constrains output with Output.object(jsonSchema), re-validates with
 * the canonical Valibot schema (drift → model_refused), charges tokens, and never
 * throws — every failure collapses into a typed envelope so the page keeps working.
 *
 * The model returns only a salient HINT; the server snaps exact aspect geometry
 * deterministically (see geometry.ts) — model pixel edges are never trusted.
 */

import { generateText, jsonSchema, Output } from 'ai';
import sharp from 'sharp';
import * as v from 'valibot';
import {
	CONFIDENCE_TIERS,
	CROP_RATIOS,
	type CropFrame,
	IMAGE_CATEGORIES,
	type ImageKitVision,
	imageKitVisionSchema,
	type VisionFailureReason,
	type VisionResponse,
	visionIsEmpty,
} from '#lib/schemas/showcase/image-kit.ts';
import { estimateTextTokens, reportedUsage, reserveTokens } from '#lib/server/ai/budget.ts';
import { IMAGE_INPUT_TOKEN_ESTIMATE, MAX_TOKENS } from '#lib/server/ai/config.ts';
import { getVisionProvider, loadProviderRegistry, type ProviderRegistry } from '#lib/server/ai/index.ts';
import { estimateCost } from '#lib/server/ai/pricing.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { snapToAspect } from './geometry';

/** Gemini "thinking" tokens, read defensively from provider metadata (null otherwise). */
function readThoughtsTokens(meta: unknown): number | null {
	const google = (meta as { google?: { usageMetadata?: { thoughtsTokenCount?: unknown } } } | undefined)?.google;
	const value = google?.usageMetadata?.thoughtsTokenCount;
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Sum known token counts; null only when every term is null. */
function sumKnown(...values: (number | null)[]): number | null {
	const known = values.filter((n): n is number => n != null);
	return known.length ? known.reduce((a, b) => a + b, 0) : null;
}

const SYSTEM = `You extract metadata AND suggest a crop region from a single image. A human reviews and approves everything.

METADATA — fill using ONLY what is visibly present:
- title: short and specific (max ~8 words). null if you truly cannot tell.
- caption: 1-2 plain sentences describing what is shown. null if unsure.
- altText: concise accessibility alt text (max ~125 chars). null only if the image is unreadable.
- keywords: 3-8 short lowercase tags. Empty array if none apply.
- category: exactly one of photo, illustration, screenshot, diagram, document, other. null if unclear.
- confidence: for EACH metadata field above, report high, medium, or low.

CROP — identify the single most important region to keep when cropping:
- crop.subjectBox: the main subject's bounding box as [ymin, xmin, ymax, xmax], integers 0-1000. Use [0,0,0,0] if there is no clear subject.
- crop.focalPoint: the single point the crop should keep centered, as [x, y] floats 0-1. Use [0.5, 0.5] if there is no clear subject.
- crop.note: one short phrase naming what the crop centers on (e.g. "the person's face"). null if none.

Rules: describe only what you can actually see. Never invent names, brands, places, or text you cannot read. Approximate crop coordinates are fine — they will be snapped to exact aspect ratios server-side. If the image is blank, corrupt, or unreadable, return null for content fields, an empty keywords array, low confidence everywhere, subjectBox [0,0,0,0], and focalPoint [0.5,0.5].`;

const USER_PROMPT = 'Analyse this image: fill the metadata and suggest the main crop region.';

/**
 * The reservation for one analysis: system and user prompt, the image, and every output token
 * (thinking included: Gemini reports thinking inside `outputTokens`, which settles it).
 */
const VISION_TOKEN_ESTIMATE = estimateTextTokens(SYSTEM + USER_PROMPT) + IMAGE_INPUT_TOKEN_ESTIMATE + MAX_TOKENS;

// The AI SDK's Output.object wants an SDK Schema (jsonSchema), not a Valibot schema directly.
// Mirrors imageKitVisionSchema; the model output is re-validated against that canonical
// Valibot schema below, so any drift between the two surfaces as model_refused.
const visionJsonSchema = jsonSchema<ImageKitVision>({
	type: 'object',
	additionalProperties: false,
	required: ['title', 'caption', 'altText', 'keywords', 'category', 'confidence', 'crop'],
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
		crop: {
			type: 'object',
			additionalProperties: false,
			required: ['subjectBox', 'focalPoint', 'note'],
			properties: {
				subjectBox: {
					type: 'array',
					items: { type: 'number' },
					minItems: 4,
					maxItems: 4,
					description: 'Main subject box [ymin,xmin,ymax,xmax], integers 0-1000. [0,0,0,0] if none.',
				},
				focalPoint: {
					type: 'array',
					items: { type: 'number' },
					minItems: 2,
					maxItems: 2,
					description: 'Crop centre point [x,y], floats 0-1. [0.5,0.5] if no clear subject.',
				},
				note: { type: ['string', 'null'], description: 'Short phrase naming the crop subject; null if none.' },
			},
		},
	},
});

export async function runVision(userId: string, bytes: Uint8Array): Promise<VisionResponse> {

	// An unreadable settings table reads as "no provider" here: the showcase's failure
	// envelope is the honest surface for it, and nothing else in the run depends on it.
	let registry: ProviderRegistry | null = null;
	try {
		registry = await loadProviderRegistry();
	} catch {
		registry = null;
	}
	const provider = registry ? getVisionProvider(registry, userId) : null;
	const model = provider?.getInstance() ?? null;
	if (!provider || !model) {
		return { ok: false, reason: 'no_provider', message: 'No vision-capable AI provider is connected.' };
	}

	let width = 0;
	let height = 0;
	try {
		const meta = await sharp(bytes).metadata();
		width = meta.width ?? 0;
		height = meta.height ?? 0;
	} catch {
		return { ok: false, reason: 'error', message: 'Could not read the image.' };
	}
	if (!width || !height) {
		return { ok: false, reason: 'error', message: 'Could not read the image dimensions.' };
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
			output: Output.object({ schema: visionJsonSchema }),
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

		const parsed = v.safeParse(imageKitVisionSchema, result.output);
		if (!parsed.success) {
			return { ok: false, reason: 'model_refused', message: 'The AI returned malformed output. Try another image.' };
		}
		const a = parsed.output;

		const inputTokens = result.usage?.inputTokens ?? null;
		const outputTokens = result.usage?.outputTokens ?? null;
		const reasoningTokens = readThoughtsTokens(result.finalStep.providerMetadata);

		if (visionIsEmpty(a)) {
			return { ok: false, reason: 'model_refused', message: 'The AI could not read this image. Try another.' };
		}

		const crops: CropFrame[] = CROP_RATIOS.map((ratio) => {
			const { rect, fallback } = snapToAspect(a.crop.focalPoint, a.crop.subjectBox, ratio, width, height);
			return { ratio, rect, fallback };
		});

		return {
			ok: true,
			fields: {
				title: a.title,
				caption: a.caption,
				altText: a.altText,
				keywords: a.keywords,
				category: a.category,
			},
			confidence: a.confidence,
			image: { width, height },
			crops,
			cropNote: a.crop.note,
			usage: {
				providerId: provider.id,
				modelId: provider.modelId,
				inputTokens,
				outputTokens,
				reasoningTokens,
				totalTokens: sumKnown(inputTokens, outputTokens),
				durationMs: Math.round(performance.now() - start),
			},
			cost: estimateCost(provider.modelId, { inputTokens, outputTokens, reasoningTokens }),
		};
	} catch (err) {
		// The provider's text decides timeout vs error and is never returned: it can echo a credential.
		const raw = err instanceof Error ? err.message : '';
		const reason: VisionFailureReason = /timeout|abort/i.test(raw) ? 'timeout' : 'error';
		console.error(`[vision] analysis failed ${describeFailure(err)}`);
		return {
			ok: false,
			reason,
			message: reason === 'timeout' ? 'Vision analysis timed out.' : 'Vision analysis failed.',
		};
	}
}
