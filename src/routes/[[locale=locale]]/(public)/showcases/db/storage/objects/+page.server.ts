import { fail } from '@sveltejs/kit';
import { commandFields } from '#lib/server/http/command-form.ts';
import { generateDownloadUrl, getObjectDetail, listShowcaseObjects } from '#lib/server/showcases/store/queries.ts';
import { classifyS3Error } from '#lib/server/store/errors.ts';
import { formatBytes } from '#lib/server/store/types.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	try {
		const objects = await listShowcaseObjects();

		return {
			title: 'Objects - Storage - Showcases',
			objects: objects.map((o) => ({
				...o,
				sizeFormatted: formatBytes(o.size),
				lastModified: o.lastModified.toISOString(),
			})),
		};
	} catch (err) {
		const storeErr = classifyS3Error(err);
		return { objects: [], error: storeErr.message };
	}
};

export const actions: Actions = {
	inspect: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['key']);
		if (!command.ok) return fail(400, { message: 'No key provided' });
		const { key } = command.fields;

		try {
			const detail = await getObjectDetail(key);
			return {
				detail: {
					...detail,
					sizeFormatted: formatBytes(detail.size),
					lastModified: detail.lastModified.toISOString(),
				},
			};
		} catch (err) {
			const storeErr = classifyS3Error(err);
			return fail(500, { message: storeErr.message });
		}
	},

	presign: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['key']);
		if (!command.ok) return fail(400, { message: 'No key provided' });
		const { key } = command.fields;
		const expiresIn = Number(formData.get('expiresIn') || 300);

		try {
			const result = await generateDownloadUrl(key, expiresIn);
			return { presigned: result };
		} catch (err) {
			const storeErr = classifyS3Error(err);
			return fail(500, { message: storeErr.message });
		}
	},
};

export const prerender = false;
