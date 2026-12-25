import { redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/i18n/index.ts';

export const load = () => {
	redirect(303, localizeHref('/showcases/cycle/form'));
};

export const prerender = 'auto';
