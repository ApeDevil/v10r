/**
 * POST ./embed — embed the AI caption (default) or the image (multimodal toggle).
 *
 * Viz-only: the returned vector is for the heatmap + cosine bars; nothing is stored.
 * The image modality uses the preview multimodal model and is isolated — any failure
 * collapses to `{ ok:false }` so the rest of the page keeps working.
 */
import { type EmbedFailureReason, type EmbedResponse, isImageId } from '#lib/schemas/showcase/image-kit.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { RetrievalError } from '#lib/server/retrieval/errors.ts';
import { embedCaptionText, embedImage, l2Norm } from '#lib/server/showcases/image-kit/index.ts';
import { buildImagekitKey, getImagekitBytes } from '#lib/server/showcases/image-kit/storage.ts';
import type { RequestHandler } from './$types';

// A multimodal image embed can outrun the ~10s serverless default; give it headroom.
export const config = { runtime: 'nodejs22.x', maxDuration: 30 };

const REASON_STATUS: Record<EmbedFailureReason, number> = {
	no_provider: 503,
	budget: 429,
	empty_source: 422,
	error: 500,
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) {
		return Response.json({ ok: false, reason: 'error', message: 'Not signed in.' } satisfies EmbedResponse, {
			status: 401,
		});
	}

	let body: { imageId?: unknown; source?: unknown; includeVector?: unknown; multimodal?: unknown };
	try {
		body = await request.json();
	} catch {
		return Response.json({ ok: false, reason: 'error', message: 'Invalid request body.' } satisfies EmbedResponse, {
			status: 400,
		});
	}
	const { imageId, source, includeVector, multimodal } = body;
	if (!isImageId(imageId)) {
		return Response.json(
			{ ok: false, reason: 'error', message: 'Missing or invalid imageId.' } satisfies EmbedResponse,
			{
				status: 400,
			},
		);
	}

	// Every embedding below reserves its tokens against the viewer's daily budget before it runs.
	const userId = locals.user.id;
	try {
		const run =
			multimodal === true
				? await embedImage(await getImagekitBytes(buildImagekitKey(userId, imageId, 'webp')), 'image/webp', userId)
				: await embedFromSource(source, userId);

		const res: EmbedResponse = {
			ok: true,
			model: run.model,
			modality: run.modality,
			dimensions: run.dimensions,
			sourceText: run.modality === 'text' && typeof source === 'string' ? source : null,
			l2Norm: l2Norm(run.vector),
			vector: includeVector === true ? run.vector : null,
			neighbors: run.neighbors,
		};
		return Response.json(res, { status: 200 });
	} catch (err) {
		if (err instanceof RetrievalError && err.kind === 'budget') {
			return Response.json({ ok: false, reason: 'budget', message: err.message } satisfies EmbedResponse, {
				status: 429,
			});
		}
		if (err instanceof EmptySourceError) {
			return Response.json({ ok: false, reason: 'empty_source', message: err.message } satisfies EmbedResponse, {
				status: 422,
			});
		}
		// The raw message only decides the reason; the response carries a fixed sentence.
		const raw = err instanceof Error ? err.message : '';
		const reason: EmbedFailureReason = /no_provider/.test(raw) ? 'no_provider' : 'error';
		if (reason === 'error') console.error('[image-kit:embed]', describeFailure(err));
		const message = reason === 'no_provider' ? 'No embedding provider is configured.' : 'Embedding failed.';
		return Response.json({ ok: false, reason, message } satisfies EmbedResponse, { status: REASON_STATUS[reason] });
	}
};

class EmptySourceError extends Error {}

async function embedFromSource(source: unknown, userId: string) {
	const text = typeof source === 'string' ? source.trim() : '';
	if (!text) throw new EmptySourceError('No caption text to embed. Run analysis first.');
	return embedCaptionText(text, userId);
}
