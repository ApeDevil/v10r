import * as v from 'valibot';
import { undoAgeRaiseSchema } from '#lib/schemas/tribe/age.ts';
import { guardApiAdmin } from '#lib/server/http/guards.ts';
import { apiError, apiNoContent, apiValidationError } from '#lib/server/http/response.ts';
import { NoAgeRaiseError, undoAgeRaise } from '#lib/server/tribe/age/index.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const guard = guardApiAdmin(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const parsed = v.safeParse(undoAgeRaiseSchema, await request.json().catch(() => null));
	if (!parsed.success) return apiValidationError(parsed.issues);

	try {
		await undoAgeRaise({
			...parsed.output,
			actor: { id: user.id, email: user.email },
			ipAddress: locals.clientIp ?? undefined,
		});
		return apiNoContent();
	} catch (error) {
		if (error instanceof NoAgeRaiseError) return apiError(error.toStatus(), error.kind, error.message);
		throw error;
	}
};
