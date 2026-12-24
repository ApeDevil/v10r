/**
 * Write a file for every request-state value a route declares (`RequestState.files` in
 * #lib/server/http/static-delivery.ts): the Atlas drawn as Wheel is a file like the Atlas drawn as
 * the default Strata, so a reader, a crawler or a shared link asking for it costs no function run.
 *
 * SvelteKit writes files only for addresses without a query. This step asks the built server for
 * each value (`writePageFiles`). The value travels in `FILE_QUERY_HEADER`, which `requestQuery`
 * reads only while building.
 *
 * Runs after `vite build`, before `static-delivery-routes.ts`, which routes requests to these files.
 */
import { FILE_QUERY_HEADER, REQUEST_STATE, requestStateFile } from '../../src/lib/server/http/static-delivery.ts';
import { writePageFiles } from './file-rendering.ts';
import { LOCALES, publicPagePath } from './static-delivery-routes.ts';

/** One file to write: the address it answers, the query it is rendered with, where it goes. */
export interface RequestStateFileJob {
	address: string;
	query: string;
	file: string;
}

/** Every file the declarations ask for, in every language. */
export function requestStateFileJobs(): RequestStateFileJob[] {
	return Object.entries(REQUEST_STATE).flatMap(([routeId, state]) => {
		const files = state.files;
		if (!files) return [];
		const path = publicPagePath(routeId);
		return ['', ...LOCALES.map((locale) => `/${locale}`)].flatMap((prefix) =>
			files.values
				.filter((value) => value !== files.pageDefault)
				.map((value) => ({
					address: `${prefix}${path}`,
					query: new URLSearchParams({ [files.query]: value }).toString(),
					file: `${prefix}${requestStateFile(path, files, value)}`,
				})),
		);
	});
}

if (import.meta.main) {
	await writePageFiles(
		'request-state-files',
		requestStateFileJobs().map(({ address, file, query }) => ({
			address,
			file,
			headers: { [FILE_QUERY_HEADER]: query },
		})),
	);
	process.exit(0);
}
