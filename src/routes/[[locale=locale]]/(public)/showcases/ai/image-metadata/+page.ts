// This URL is published in pattern-library/registry.json to external MCP consumers,
// so stale copies keep resolving via this 308.
import { redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/i18n/index.ts';

export const load = () => {
	redirect(308, localizeHref('/showcases/toolkits/image-metadata'));
};
