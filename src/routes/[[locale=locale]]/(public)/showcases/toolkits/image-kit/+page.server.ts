/**
 * Not localized: every user-facing string below is a literal or a humanized
 * enum key.
 */
import { fail, redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/i18n/index.ts';
import { getVisionProvider, loadProviderRegistry, type ProviderEntry } from '#lib/server/ai/index.ts';
import { ImageMetaError } from '#lib/server/imagemeta/index.ts';
import { estimatePreRunCost, ingestEphemeralImage } from '#lib/server/showcases/image-kit/index.ts';
import { getImagekitReadUrl } from '#lib/server/showcases/image-kit/storage.ts';
import type { Actions, PageServerLoad } from './$types';
import { SAMPLE_RUN } from './sample-run';

const PAGE_TITLE = 'Image Kit - Toolkits - Showcases';

const signInFirst = () => localizeHref(`/auth/login?returnTo=${encodeURIComponent('/showcases/toolkits/image-kit')}`);

/** The vision provider for this user, or null — including when the settings cannot be read. */
async function visionProviderFor(userId: string): Promise<ProviderEntry | null> {
	try {
		return getVisionProvider(await loadProviderRegistry(), userId);
	} catch {
		return null;
	}
}

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) return { title: PAGE_TITLE, aiAvailable: false, sample: SAMPLE_RUN };

	const provider = await visionProviderFor(locals.user.id);
	return {
		title: PAGE_TITLE,
		aiAvailable: !!provider,
		sample: null,
	};
};

export const actions: Actions = {
	/**
	 * Multipart upload → ephemeral ingest (validate/process/store, NO DB row) →
	 * presigned preview URL + a pre-run cost estimate. The client wires the returned
	 * imageId into its state and gates the Run button on it.
	 */
	upload: async ({ request, locals }) => {
		if (!locals.user) redirect(303, signInFirst());

		const formData = await request.formData();
		const file = formData.get('image');
		if (!(file instanceof File) || file.size === 0) {
			return fail(400, { uploadError: 'Choose an image to upload.' });
		}

		try {
			const result = await ingestEphemeralImage(locals.user.id, file);
			const previewUrl = await getImagekitReadUrl(result.storageKey);
			const provider = await visionProviderFor(locals.user.id);
			const estimate = provider
				? estimatePreRunCost(provider.modelId, { width: result.width, height: result.height })
				: null;

			return {
				uploaded: {
					imageId: result.imageId,
					previewUrl,
					width: result.width,
					height: result.height,
					fileSize: result.fileSize,
					estimate,
				},
			};
		} catch (err) {
			if (err instanceof ImageMetaError) {
				return fail(err.toStatus(), { uploadError: err.message });
			}
			throw err;
		}
	},
};

export const prerender = false;
