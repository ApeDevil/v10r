import { error } from '@sveltejs/kit';
import { tc } from '#lib/i18n/translate.ts';
import { getPublishedPostForSlug } from '#lib/server/blog/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const locale = locals.locale;

	const localized = await getPublishedPostForSlug(params.slug, locale);

	if (!localized && locale !== 'en') {
		error(404, 'Post not available in this language');
	}

	const post = localized ?? (locale === 'en' ? null : await getPublishedPostForSlug(params.slug, 'en'));
	if (!post) {
		error(404, 'Post not found');
	}

	const tags = post.tags.map((t) => ({ ...t, name: tc(t.name, t.nameI18n, locale) }));

	return {
		title: post.revision.title,
		post: { ...post, tags },
	};
};
