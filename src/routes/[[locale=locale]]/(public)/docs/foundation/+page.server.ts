import { getManifest } from '#lib/server/docs/loader.ts';
import { sectionHead } from '#lib/server/docs/section-head.ts';

export const load = ({ locals: { locale } }) => ({
	...sectionHead('foundation', locale),
	entries: getManifest().foundation,
});
