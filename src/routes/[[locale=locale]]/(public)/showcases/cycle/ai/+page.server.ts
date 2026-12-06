import { fail } from '@sveltejs/kit';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { ANONYMOUS_BUDGET_ID } from '#lib/server/ai/index.ts';
import { getClientIp } from '#lib/server/http/client-ip.ts';
import { createLimiter } from '#lib/server/http/rate-limit.ts';
import { executeAiCycle } from '#lib/server/showcases/cycle/index.ts';
import type { SimulateAiError } from '#lib/showcases/cycle/types.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * A run embeds the query and asks the site's model, for anyone, signed in or not. It is the one
 * anonymous path to model inference, so it is bounded twice: per address, and for all anonymous
 * visitors together, which is what a crawl from many addresses would spend
 * (docs/foundation/cost-exposure-inventory.md). Its tokens are then charged, before the calls
 * run, to the account's daily budget or to the one budget all anonymous visitors share.
 */
const perAddress = createLimiter('rl:cycle-ai', 5, '1 m');
const anonymousTotal = createLimiter('rl:cycle-ai:anonymous', 60, '1 h');
const ANONYMOUS = 'all';
/** A question, not a document: the prompt is the query itself. */
const MAX_QUERY_LENGTH = 500;

export const load: PageServerLoad = async () => ({});

export const actions: Actions = {
	run: async (event) => {
		const { request, locals } = event;
		const userId = locals.user?.id ?? ANONYMOUS_BUDGET_ID;
		const data = await request.formData();
		const queryValue = data.get('query');
		const query = typeof queryValue === 'string' ? queryValue.trim() : '';
		const simulateError = (data.get('simulateError') as SimulateAiError) || undefined;

		if (!query) return fail(400, { error: 'Query is required' });
		if (query.length > MAX_QUERY_LENGTH)
			return fail(400, { error: `Keep the query under ${MAX_QUERY_LENGTH} characters` });

		const admitted =
			(await perAddress.limit(ipLimitKey(getClientIp(event)))).success &&
			(locals.user != null || (await anonymousTotal.limit(ANONYMOUS)).success);
		if (!admitted) return fail(429, { error: 'Too many runs. Try again in a minute.' });

		const result = await executeAiCycle({ query, simulateError }, userId);
		return {
			title: 'AI Cycle - Request Cycle - Showcases',
			trace: result.trace,
			success: result.success,
			error: result.error,
			answer: result.answer,
		};
	},
};
