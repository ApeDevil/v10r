import { fail } from '@sveltejs/kit';
import { executeAiCycle } from '#lib/server/showcases/cycle/index.ts';
import type { SimulateAiError } from '#lib/showcases/cycle/types.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({});

export const actions: Actions = {
	run: async ({ request, locals }) => {
		const userId = locals.user?.id ?? 'anonymous';
		const data = await request.formData();
		const queryValue = data.get('query');
		const query = typeof queryValue === 'string' ? queryValue.trim() : '';
		const simulateError = (data.get('simulateError') as SimulateAiError) || undefined;

		if (!query) return fail(400, { error: 'Query is required' });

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
