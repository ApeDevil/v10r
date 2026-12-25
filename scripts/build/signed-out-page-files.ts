import { SIGNED_OUT_PAGE_FILES, signedOutPageFile } from '../../src/lib/server/http/static-delivery.ts';
import { type FileJob, writePageFiles } from './file-rendering.ts';
import { withoutActions } from './form-page-files.ts';
import { LOCALES } from './static-delivery-routes.ts';

export function signedOutPageFileJobs(): FileJob[] {
	return ['', ...LOCALES.map((locale) => `/${locale}`)].flatMap((prefix) =>
		SIGNED_OUT_PAGE_FILES.map((path) => ({
			address: `${prefix}${path}`,
			file: `${prefix}${signedOutPageFile(path)}`,
		})),
	);
}

if (import.meta.main) {
	await writePageFiles('signed-out-page-files', signedOutPageFileJobs(), (manifest) =>
		withoutActions(manifest, SIGNED_OUT_PAGE_FILES),
	);
	process.exit(0);
}
