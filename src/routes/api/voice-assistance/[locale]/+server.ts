import { isLocale, locales } from '#lib/i18n/index.ts';
import { voiceAssistanceHtml } from '#lib/server/narration/index.ts';
import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () => locales.map((locale) => ({ locale }));

export const GET: RequestHandler = ({ params }) => {
	if (!isLocale(params.locale)) return Response.json({ html: '' }, { status: 404 });
	return Response.json({ html: voiceAssistanceHtml(params.locale) });
};
