import { fail } from '@sveltejs/kit';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { admitOperation, resolveCaller } from '#lib/server/entitlement/index.ts';
import { getClientIp } from '#lib/server/http/client-ip.ts';
import { executeAiCycle } from '#lib/server/showcases/cycle/index.ts';
import type { SimulateAiError } from '#lib/showcases/cycle/types.ts';
import type { Actions, PageServerLoad } from './$types';

/** A question, not a document: the prompt is the query itself. */
const MAX_QUERY_LENGTH = 500;

export const load: PageServerLoad = async () => ({});

export const actions: Actions = {
	run: async (event) => {
		const { request, locals } = event;
		const data = await request.formData();
		const queryValue = data.get('query');
		const query = typeof queryValue === 'string' ? queryValue.trim() : '';
		const simulateError = (data.get('simulateError') as SimulateAiError) || undefined;

		if (!query) return fail(400, { error: 'Query is required' });
		if (query.length > MAX_QUERY_LENGTH)
			return fail(400, { error: `Keep the query under ${MAX_QUERY_LENGTH} characters` });

		const { user, session } = locals;
		const caller = resolveCaller({
			user,
			session,
			userAgent: request.headers.get('user-agent') ?? '',
			addressKey: ipLimitKey(getClientIp(event)),
		});
		const admission = await admitOperation('model-inference-showcase', caller);
		if (!admission.admitted) {
			if (admission.reason === 'exhausted') return fail(429, { error: 'Too many runs. Try again in a minute.' });
			return fail(403, { error: 'Running the model needs a person at the keyboard or a signed-in account.' });
		}

		const result = await executeAiCycle({ query, simulateError }, admission.budgetId);
		return {
			title: 'AI Cycle - Request Cycle - Showcases',
			trace: result.trace,
			success: result.success,
			error: result.error,
			answer: result.answer,
		};
	},
};
