import { PUBLIC_ROUTE_PREFIX } from '../../src/lib/server/http/crawlable-address.ts';
import { FORM_PAGE_FILES, formPageFile } from '../../src/lib/server/http/static-delivery.ts';
import { type FileJob, type ServerManifest, writePageFiles } from './file-rendering.ts';
import { LOCALES } from './static-delivery-routes.ts';

export function formPageFileJobs(): FileJob[] {
	return ['', ...LOCALES.map((locale) => `/${locale}`)].flatMap((prefix) =>
		FORM_PAGE_FILES.map((path) => ({ address: `${prefix}${path}`, file: `${prefix}${formPageFile(path)}` })),
	);
}

/** The manifest with these pages as SvelteKit would write them to files: no actions, prerendered. */
export function withoutActions(manifest: ServerManifest, pagePaths: readonly string[]): ServerManifest {
	const nodes = [...manifest.nodes];
	for (const path of pagePaths) {
		const leaf = manifest.routes.find(({ id }) => id === `${PUBLIC_ROUTE_PREFIX}${path}`)?.page?.leaf;
		if (leaf === undefined) throw new Error(`form-page-files: the build has no page ${path}`);
		const load = nodes[leaf];
		nodes[leaf] = async () => {
			const node = await load();
			return {
				...node,
				universal: node.universal && { ...node.universal, prerender: true },
				server: { ...node.server, actions: undefined, prerender: true },
			};
		};
	}
	return { ...manifest, nodes };
}

if (import.meta.main) {
	await writePageFiles('form-page-files', formPageFileJobs(), (manifest) => withoutActions(manifest, FORM_PAGE_FILES));
	process.exit(0);
}
