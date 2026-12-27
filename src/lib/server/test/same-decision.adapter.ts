import { fail } from '@sveltejs/kit';
import { readCommandFields } from '#lib/server/http/command-form.ts';
import { guardApiUser, requireAuth } from '#lib/server/http/guards.ts';
import { apiCreated, apiError } from '#lib/server/http/response.ts';
import type { EntryPoint } from './same-decision.fixture';

type PublishEntry = (userId: string, title: string) => Promise<boolean>;

export const formAction = (publishEntry: PublishEntry): EntryPoint => ({
	accepts: 'form',
	handle: async ({ request, locals }) => {
		const { user } = requireAuth(locals);
		const command = await readCommandFields(request, ['title']);
		if (!command.ok) return fail(400, { error: 'title required' });
		if (!(await publishEntry(user.id, command.fields.title))) return fail(403, { error: 'not permitted' });
		return { published: true };
	},
});

export const apiEndpoint = (publishEntry: PublishEntry): EntryPoint => ({
	accepts: 'json',
	handle: async ({ request, locals }) => {
		const guard = guardApiUser(locals);
		if ('error' in guard) return guard.error;
		const { title } = (await request.json()) as { title: string };
		if (!(await publishEntry(guard.user.id, title))) return apiError(403, 'forbidden_no_grant', 'Not permitted');
		return apiCreated({ title });
	},
});
