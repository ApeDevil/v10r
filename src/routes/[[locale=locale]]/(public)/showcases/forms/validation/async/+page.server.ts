import { fail, message, setError, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters';
import { asyncSchema } from '#lib/schemas/showcase/validation.ts';
import { isUsernameAvailable } from '#lib/server/showcases/username-availability.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const form = await superValidate(valibot(asyncSchema));
	return { title: 'Async - Validation - Showcases', form };
};

export const actions: Actions = {
	default: async ({ request }) => {
		const form = await superValidate(request, valibot(asyncSchema));

		if (!form.valid) {
			return fail(400, { form });
		}

		if (!isUsernameAvailable(form.data.username)) {
			return setError(form, 'username', 'This username is taken');
		}

		return message(form, `Registration submitted for ${form.data.username}.`);
	},
};

export const prerender = false;
