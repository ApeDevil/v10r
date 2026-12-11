import { describeFailure } from '#lib/server/errors/index.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import { getDemoState } from '#lib/server/mcp/demo/state.ts';
import type { PageServerLoad } from './$types';

/**
 * Inherits the admin guard from `admin/+layout.server.ts` and re-asserts it here (defence in
 * depth).
 */
export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);
	try {
		const state = await getDemoState();
		return {
			title: 'MCP Test',
			state,
			unavailable: false,
		};
	} catch (cause) {
		// Log the real cause server-side; never surface raw DB/SQL text to the page.
		console.error('[admin/mcp] demo state unavailable:', describeFailure(cause));
		return {
			title: 'MCP Test',
			state: null,
			unavailable: true,
		};
	}
};
