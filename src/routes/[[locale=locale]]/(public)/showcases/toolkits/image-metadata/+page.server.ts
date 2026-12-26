/**
 * Not localized: every user-facing string below is a literal or a humanized
 * enum key.
 */
import { redirect } from '@sveltejs/kit';
import { fail, message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters';
import { localizeHref } from '#lib/i18n/index.ts';
import {
	emptyImageMetadata,
	type FieldProvenance,
	imageMetadataSaveSchema,
	METADATA_FIELD_KEYS,
	PROVENANCE_STATES,
	type ProvenanceState,
} from '#lib/schemas/image-metadata.ts';
import { getVisionProvider, loadProviderRegistry } from '#lib/server/ai/index.ts';
import { ImageMetaError, ingestImage, saveImageMetadata } from '#lib/server/imagemeta/index.ts';
import { getImagemetaReadUrl } from '#lib/server/store/image.ts';
import { SAMPLE_IMAGE } from '../sample-image';
import type { Actions, PageServerLoad } from './$types';

const PAGE_TITLE = 'Image Metadata Reader - AI - Showcases';

const signInFirst = () =>
	localizeHref(`/auth/login?returnTo=${encodeURIComponent('/showcases/toolkits/image-metadata')}`);

const sampleForm = () =>
	superValidate(
		{
			...emptyImageMetadata(''),
			title: SAMPLE_IMAGE.title,
			caption: SAMPLE_IMAGE.caption,
			altText: SAMPLE_IMAGE.altText,
			keywords: [...SAMPLE_IMAGE.keywords],
		},
		valibot(imageMetadataSaveSchema),
		{ errors: false },
	);

/**
 * Defensively parse the `fieldProvenance` JSON hidden field into a complete
 * FieldProvenance record. Provenance is advisory audit metadata, not a
 * Superforms field — so a missing/garbage value must never block a save:
 * every key defaults to 'human' (the user is, after all, clicking save).
 */
function parseProvenance(raw: FormDataEntryValue | null): FieldProvenance {
	const out = {} as FieldProvenance;
	let parsed: Record<string, unknown> = {};
	if (typeof raw === 'string') {
		try {
			const candidate = JSON.parse(raw);
			if (candidate && typeof candidate === 'object') {
				parsed = candidate as Record<string, unknown>;
			}
		} catch {
			// fall through to all-'human' default
		}
	}
	const valid = new Set<ProvenanceState>(PROVENANCE_STATES);
	for (const key of METADATA_FIELD_KEYS) {
		const v = parsed[key];
		out[key] = typeof v === 'string' && valid.has(v as ProvenanceState) ? (v as ProvenanceState) : 'human';
	}
	return out;
}

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) return { title: PAGE_TITLE, form: await sampleForm(), aiAvailable: false, sample: SAMPLE_IMAGE };

	const form = await superValidate(emptyImageMetadata(''), valibot(imageMetadataSaveSchema));

	return {
		title: PAGE_TITLE,
		form,
		sample: null,
		aiAvailable: await loadProviderRegistry()
			.then((registry) => !!getVisionProvider(registry, locals.user?.id))
			.catch(() => false),
	};
};

export const actions: Actions = {
	/**
	 * Multipart upload → ingest (validate/process/store) → presigned preview URL.
	 * Never touches the Superforms `form`; the client wires the returned imageId
	 * into the hidden field and reads exif for the GPS opt-in row.
	 */
	upload: async ({ request, locals }) => {
		if (!locals.user) redirect(303, signInFirst());

		const formData = await request.formData();
		const file = formData.get('image');

		if (!(file instanceof File) || file.size === 0) {
			return fail(400, { uploadError: 'Choose an image to upload.' });
		}

		try {
			const result = await ingestImage(locals.user.id, file);
			const previewUrl = await getImagemetaReadUrl(result.storageKey);

			return {
				uploaded: {
					imageId: result.imageId,
					previewUrl,
					width: result.width,
					height: result.height,
					exifGps: result.exif.gps,
					exifDate: result.exif.dateTimeOriginal,
				},
			};
		} catch (err) {
			if (err instanceof ImageMetaError) {
				return fail(err.toStatus(), { uploadError: err.message });
			}
			throw err;
		}
	},

	/**
	 * Validate against the strict save schema, then persist with provenance audit.
	 * `fieldProvenance` rides along as a JSON hidden field (NOT a Superforms
	 * nested field), parsed defensively above.
	 */
	save: async ({ request, locals }) => {
		if (!locals.user) redirect(303, signInFirst());

		const formData = await request.formData();
		const form = await superValidate(formData, valibot(imageMetadataSaveSchema));

		if (!form.valid) {
			return fail(400, { form });
		}

		const provenance = parseProvenance(formData.get('fieldProvenance'));

		await saveImageMetadata(locals.user.id, form.data, provenance);

		return message(form, 'Metadata saved.');
	},
};

export const prerender = false;
