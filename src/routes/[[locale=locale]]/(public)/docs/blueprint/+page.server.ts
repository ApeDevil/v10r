import { getManifest } from '#lib/server/docs/loader.ts';
import { sectionHead } from '#lib/server/docs/section-head.ts';
import { blueprintTopics } from '#lib/server/docs/topics.ts';

export const load = ({ locals: { locale } }) => ({
	...sectionHead('blueprint', locale),
	topics: blueprintTopics(getManifest().blueprint),
});
