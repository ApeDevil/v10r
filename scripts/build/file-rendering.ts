import { createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { SITE_ORIGIN } from '../../src/lib/experiences/experience-address.ts';

const SERVER = `${process.cwd()}/.svelte-kit/output/server`;
const STATIC = '.vercel/output/static';

export interface PageNode {
	universal?: { prerender?: unknown };
	server?: { actions?: unknown; prerender?: unknown };
}

export interface ServerManifest {
	nodes: (() => Promise<PageNode>)[];
	routes: { id: string; page: { leaf: number } | null }[];
}

export interface FileJob {
	address: string;
	file: string;
	headers?: Record<string, string>;
}

/**
 * Write pages as files the way SvelteKit's prerendering does (`configure` with `building` and
 * `prerendering`): the same shell, the same Content-Security-Policy hashes, the device shell
 * applied in the browser. The page's own address is rendered, so its canonical link and its
 * hydration name that address, whatever the file is called.
 */
export async function writePageFiles(
	step: string,
	jobs: readonly FileJob[],
	adapted: (manifest: ServerManifest) => ServerManifest = (manifest) => manifest,
): Promise<void> {
	const { manifest } = (await import(pathToFileURL(`${SERVER}/manifest-full.js`).href)) as {
		manifest: ServerManifest;
	};
	const { configure } = await import(pathToFileURL(`${SERVER}/index.js`).href);
	const { init, respond } = await configure({
		building: true,
		prerendering: true,
		env: process.env,
		manifest: adapted(manifest),
		read: (file: string) => Readable.toWeb(createReadStream(`${SERVER}/${file}`)),
	});
	await init();
	for (const { address, file, headers } of jobs) {
		const label = `${step}: ${address} (${file})`;
		const response: Response = await respond(new Request(`${SITE_ORIGIN}${address}`, { headers }), {
			getClientAddress() {
				throw new Error(`${label} asked for the client address`);
			},
			prerendering: { dependencies: new Map(), remote_responses: new Map(), resolved_route_ids: new Set() },
			read: (path: string) => readFileSync(`${SERVER}/${path}`),
		});
		if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('text/html'))
			throw new Error(`${label} answered ${response.status}`);
		const target = `${STATIC}${file}`;
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, Buffer.from(await response.arrayBuffer()));
	}
	console.log(`${step}: ${jobs.length} file(s) written`);
}
