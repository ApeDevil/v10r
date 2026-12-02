import { executeCycle } from '#lib/server/showcases/cycle/index.ts';
import type { SimulateError } from '#lib/showcases/cycle/types.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({});

export const actions: Actions = {
	run: async ({ request }) => {
		const data = await request.formData();
		const labelValue = data.get('label');
		const label = typeof labelValue === 'string' ? labelValue : 'API Call';
		const simulateError = (data.get('simulateError') as SimulateError) || undefined;

		const result = await executeCycle({ label, simulateError }, 'api');

		return {
			title: 'API Cycle - Request Cycle - Showcases',
			trace: result.trace,
			success: result.success,
			error: result.error,
		};
	},
};
