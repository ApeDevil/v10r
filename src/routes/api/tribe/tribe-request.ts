import * as v from 'valibot';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { ServerError } from '#lib/server/errors/index.ts';
import { payloadTooLargeResponse, readJsonBounded } from '#lib/server/http/body.ts';
import { createLimiter, createLocalLimiter, type Limiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiValidationError } from '#lib/server/http/response.ts';

const MAX_TRIBE_BODY_BYTES = 32 * 1024;

const readsPerClient = createLocalLimiter(120, '1 m');
const readsPerInstance = createLocalLimiter(1200, '1 m');
const postsPerMinute = createLimiter('ratelimit:tribe:post', 5, '1 m');
const postsPerHour = createLimiter('ratelimit:tribe:post:hour', 30, '1 h');
const changesPerMinute = createLimiter('ratelimit:tribe:change', 20, '1 m');

async function refusalOf(limiters: readonly Limiter[], key: string): Promise<Response | null> {
	for (const limiter of limiters) {
		const { success, reset } = await limiter.limit(key);
		if (!success) return rateLimitResponse(reset);
	}
	return null;
}

export async function overReadLimit(locals: App.Locals): Promise<Response | null> {
	return (
		(await refusalOf([readsPerClient], ipLimitKey(locals.clientIp))) ?? (await refusalOf([readsPerInstance], 'all'))
	);
}

export const overPostLimit = (userId: string) => refusalOf([postsPerMinute, postsPerHour], userId);

export const overChangeLimit = (userId: string) => refusalOf([changesPerMinute], userId);

export const seedInQuery = (query: URLSearchParams) => ({ type: query.get('type'), id: query.get('id') });

export async function answerInput<Schema extends v.GenericSchema>(
	schema: Schema,
	input: unknown,
	answer: (accepted: v.InferOutput<Schema>) => Promise<Response>,
): Promise<Response> {
	const parsed = v.safeParse(schema, input);
	if (!parsed.success) return apiValidationError(parsed.issues);
	try {
		return await answer(parsed.output);
	} catch (error) {
		if (error instanceof ServerError && error.toStatus() < 500) {
			return apiError(error.toStatus(), error.kind, `Refused: ${error.kind}`);
		}
		throw error;
	}
}

export async function answerBody<Schema extends v.GenericSchema>(
	schema: Schema,
	request: Request,
	answer: (accepted: v.InferOutput<Schema>) => Promise<Response>,
): Promise<Response> {
	const body = await readJsonBounded(request, MAX_TRIBE_BODY_BYTES);
	if (body.ok) return answerInput(schema, body.value, answer);
	if (body.reason === 'too_large') return payloadTooLargeResponse(MAX_TRIBE_BODY_BYTES);
	return apiError(400, 'invalid_body', 'Request body must be valid JSON.');
}
