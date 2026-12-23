import ButtonSource from '#lib/components/primitives/button/Button.svelte?raw';
import ButtonVariants from '#lib/components/primitives/button/button.ts?raw';
import SpinnerSource from '#lib/components/primitives/spinner/Spinner.svelte?raw';
import { baseLocale, locales } from '#lib/i18n/index.ts';
import { highlight } from '#lib/server/shiki.ts';
import type { PageServerLoad } from './$types';

export const prerender = true;

export const entries = () => locales.map((locale) => ({ locale: locale === baseLocale ? undefined : locale }));

export const load: PageServerLoad = async () => {
	const [buttonHtml, buttonVariantsHtml, spinnerHtml] = await Promise.all([
		highlight(ButtonSource, 'svelte'),
		highlight(ButtonVariants, 'typescript'),
		highlight(SpinnerSource, 'svelte'),
	]);

	return {
		title: 'Primitives - UI Showcase',
		sources: {
			button: { html: buttonHtml, language: 'svelte', filename: 'Button.svelte' },
			buttonVariants: {
				html: buttonVariantsHtml,
				language: 'typescript',
				filename: 'button.ts',
			},
			spinner: { html: spinnerHtml, language: 'svelte', filename: 'Spinner.svelte' },
		},
	};
};
