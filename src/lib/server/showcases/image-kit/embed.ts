/**
 * Embedding showcase core.
 *
 * Default (text modality): embed the AI-generated caption with the SAME text model
 * the retrieval pipeline uses (`gemini-embedding-001`, 1536-dim) — the honest "this is how
 * retrieval indexes an image: via its description" story. Reuses `generateEmbedding`.
 *
 * Optional (image modality, off by default): embed the actual IMAGE with the
 * multimodal `gemini-embedding-2-preview`. VIZ-ONLY — never written anywhere
 * (dimension-incompatible with the 1536-d text index, and the whole page persists
 * nothing). The corpus is re-embedded with the same model so cosine is comparable.
 */
import { createGoogle } from '@ai-sdk/google';
import { embed, embedMany } from 'ai';
import type { EmbedNeighbor } from '#lib/schemas/showcase/image-kit.ts';
import { loadEmbeddingConnection, reserveTokens } from '#lib/server/ai/index.ts';
import { incrEmbeddingCalls } from '#lib/server/ai/provider-usage.ts';
import { generateEmbedding, generateEmbeddings, reserveEmbedding } from '#lib/server/retrieval/embed.ts';
import { RetrievalError } from '#lib/server/retrieval/index.ts';
import { EMBEDDING_MODEL } from '#lib/server/retrieval-shared/embed-config.ts';
import { type CorpusVector, getCorpus } from './corpus';

const MULTIMODAL_MODEL = 'gemini-embedding-2-preview';
/**
 * What one image is reserved at before the provider reports its usage: four 768-pixel tiles at
 * 258 tokens each, Gemini's documented image rate. A conservative estimate, settled afterwards.
 */
const IMAGE_EMBED_TOKEN_ESTIMATE = 4 * 258;

export function l2Norm(vec: number[]): number {
	let sum = 0;
	for (const x of vec) sum += x * x;
	return Math.sqrt(sum);
}

export function cosineSimilarity(a: number[], b: number[]): number {
	if (a.length !== b.length || a.length === 0) return 0;
	let dot = 0;
	let na = 0;
	let nb = 0;
	for (let i = 0; i < a.length; i++) {
		dot += a[i] * b[i];
		na += a[i] * a[i];
		nb += b[i] * b[i];
	}
	const denom = Math.sqrt(na) * Math.sqrt(nb);
	return denom === 0 ? 0 : dot / denom;
}

/** Cosine similarity of a query vector to each corpus entry, sorted desc. */
export function neighborsFrom(query: number[], corpus: CorpusVector[]): EmbedNeighbor[] {
	return corpus
		.map((c) => ({ label: c.label, similarity: cosineSimilarity(query, c.vector) }))
		.sort((a, b) => b.similarity - a.similarity);
}

export interface EmbedRun {
	vector: number[];
	dimensions: number;
	model: string;
	modality: 'text' | 'image';
	neighbors: EmbedNeighbor[];
}

/** Embed the AI caption (text). Throws on provider/quota failure; the RPC maps it. */
/**
 * Every embedding here is a showcase, so optional: each is charged to the viewer's daily AI
 * budget before it runs, and refused (`RetrievalError('budget')`) when the budget is spent or
 * cannot be checked.
 */
export async function embedCaptionText(text: string, budgetId: string): Promise<EmbedRun> {
	const budget = { budgetId, optional: true };
	const vector = await generateEmbedding(text, budget); // gemini-embedding-001, RETRIEVAL_QUERY
	const corpus = await getCorpus('text', (texts) => generateEmbeddings(texts, budget)); // RETRIEVAL_DOCUMENT
	return {
		vector,
		dimensions: vector.length,
		model: EMBEDDING_MODEL,
		modality: 'text',
		neighbors: neighborsFrom(vector, corpus),
	};
}

/** Embed the actual image (multimodal, off by default). Throws on failure; the RPC isolates it. */
export async function embedImage(bytes: Uint8Array, mimeType: string, budgetId: string): Promise<EmbedRun> {
	const connection = await loadEmbeddingConnection();
	if ('unavailable' in connection) throw new Error('no_provider');

	const model = createGoogle({ apiKey: connection.apiKey }).embedding(MULTIMODAL_MODEL);
	const base64 = Buffer.from(bytes).toString('base64');
	const admission = await reserveTokens(budgetId, IMAGE_EMBED_TOKEN_ESTIMATE, { optional: true });
	if (!admission.admitted) throw new RetrievalError('budget', admission.decision.reason);
	const result = await embed({
		model,
		value: '',
		providerOptions: { google: { content: [[{ inlineData: { mimeType, data: base64 } }]] } },
		maxRetries: 0,
	});
	void incrEmbeddingCalls(1);
	await admission.reservation.settle(result.usage?.tokens);
	const vector = result.embedding;

	// Corpus embedded with the SAME multimodal model (text inputs land in the shared space).
	const corpus = await getCorpus('image', async (texts) => {
		const reservation = await reserveEmbedding(texts, { budgetId, optional: true });
		const r = await embedMany({ model, values: texts, maxRetries: 0 });
		void incrEmbeddingCalls(1);
		await reservation.settle(r.usage?.tokens);
		return r.embeddings;
	});

	return {
		vector,
		dimensions: vector.length,
		model: MULTIMODAL_MODEL,
		modality: 'image',
		neighbors: neighborsFrom(vector, corpus),
	};
}
