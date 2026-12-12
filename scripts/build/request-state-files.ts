/**
 * Write a file for every request-state value a route declares (`RequestState.files` in
 * #lib/server/http/static-delivery.ts): the Atlas drawn as Wheel is a file like the Atlas drawn as
 * the default Strata, so a reader, a crawler or a shared link asking for it costs no function run.
 *
 * SvelteKit writes files only for addresses without a query. This step asks the built server for
 * each value the same way SvelteKit's prerendering does (`configure` with `building` and
 * `prerendering`), so the file is what a prerendered page is: the same shell, the same
 * Content-Security-Policy hashes, the device shell applied in the browser. The value travels in
 * `FILE_QUERY_HEADER`, which `requestQuery` reads only while building; the address the page is
 * rendered for is the page's own, so its canonical link and its hydration name that address.
 *
 * Runs after `vite build`, before `static-delivery-routes.ts`, which routes requests to these files.
 */
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { SITE_ORIGIN } from '../../src/lib/experiences/experience-address.ts';
import { FILE_QUERY_HEADER, REQUEST_STATE, requestStateFile } from '../../src/lib/server/http/static-delivery.ts';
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
	const out = `${process.cwd()}/.svelte-kit/output`;
	const staticDir = '.vercel/output/static';
	const { manifest } = await import(pathToFileURL(`${out}/server/manifest-full.js`).href);
	const { configure } = await import(pathToFileURL(`${out}/server/index.js`).href);
	const read = (file: string) => readFileSync(`${out}/server/${file}`);
	const { init, respond } = await configure({
		building: true,
		prerendering: true,
		env: process.env,
		manifest,
		read: (file: string) => Readable.toWeb(createReadStream(`${out}/server/${file}`)),
	});
	await init();

	const jobs = requestStateFileJobs();
	for (const job of jobs) {
		const response: Response = await respond(
			new Request(`${SITE_ORIGIN}${job.address}`, { headers: { [FILE_QUERY_HEADER]: job.query } }),
			{
				getClientAddress() {
					throw new Error(`request-state-files: ${job.address}?${job.query} asked for the client address`);
				},
				prerendering: { dependencies: new Map(), remote_responses: new Map(), resolved_route_ids: new Set() },
				read,
			},
		);
		if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('text/html'))
			throw new Error(`request-state-files: ${job.address}?${job.query} answered ${response.status}`);
		const target = `${staticDir}${job.file}`;
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, Buffer.from(await response.arrayBuffer()));
	}
	console.log(`request-state-files: ${jobs.length} file(s) written for request-state values`);
	process.exit(0);
}
