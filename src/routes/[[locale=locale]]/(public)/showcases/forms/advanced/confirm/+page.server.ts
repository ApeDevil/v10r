import { fail, message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters';
import { confirmSchema } from '#lib/schemas/showcase/advanced.ts';
import type { Actions, PageServerLoad } from './$types';

const mockItems = [
	{ id: 1, name: 'Project Alpha', type: 'Repository' },
	{ id: 2, name: 'Design Assets', type: 'Folder' },
	{ id: 3, name: 'API Keys', type: 'Secret' },
];

export const load: PageServerLoad = async () => {
	const form = await superValidate(valibot(confirmSchema));
	return { title: 'Confirm - Advanced - Showcases', form, items: mockItems };
};

export const actions: Actions = {
	delete: async ({ request }) => {
		const form = await superValidate(request, valibot(confirmSchema));

		if (!form.valid) {
			return fail(400, { form });
		}

		await new Promise((r) => setTimeout(r, 500));

		return message(form, 'All items have been permanently deleted.');
	},
};

export const prerender = false;
