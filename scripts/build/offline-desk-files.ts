/**
 * Everything the offline Desk can need once it runs: its code, the parts loaded only when a document asks for them, their
 * styles and workers. Read from the finished client build and written into the service worker, which is built after it, so
 * a worker and its list are always of one release. In development the list stays empty.
 *
 * The list has a limit in bytes, because every browser that asked for the offline Desk downloads all of it.
 * Fonts are left out: a page without them falls back to the measured system faces, and all of them weigh more than the Desk.
 */
import type { Plugin } from 'vite';

const PAGE = '/src/routes/offline/+page.svelte';
const LIST_MODULE = '/src/service-worker/offline-desk-files.ts';
/** Loaded later by shared code, and never by the Desk on this device: it sends no telemetry and reads nothing aloud. */
const NEVER_LOADED = ['/src/lib/read-aloud/narration.ts', '/node_modules/web-vitals/'];
/** Uncompressed, as the browser stores it. */
export const MAX_BYTES = 2_000_000;
const FILE_NAME = /[\w.~-]+\.(?:js|css|wasm|svg|png|webp|json)\b/g;

export type BuiltFile =
	| {
			type: 'chunk';
			fileName: string;
			code: string;
			moduleIds: readonly string[];
			facadeModuleId?: string | null;
			imports: readonly string[];
			dynamicImports: readonly string[];
			viteMetadata?: { importedCss: ReadonlySet<string>; importedAssets: ReadonlySet<string> };
	  }
	| { type: 'asset'; fileName: string; source: string | Uint8Array };

export function filesReachedFrom(moduleId: string, bundle: Readonly<Record<string, BuiltFile>>): string[] {
	const start = Object.values(bundle).find(
		(file) => file.type === 'chunk' && file.moduleIds.some((id) => id.endsWith(moduleId)),
	);
	if (!start) throw new Error(`offline-desk-files: no chunk of the build holds ${moduleId}`);

	const assets = new Map(
		Object.values(bundle)
			.filter((file) => file.type === 'asset')
			.map((file) => [file.fileName.slice(file.fileName.lastIndexOf('/') + 1), file.fileName]),
	);
	const neverLoaded = (name: string) => {
		const file = bundle[name];
		return file?.type === 'chunk' && NEVER_LOADED.some((path) => file.facadeModuleId?.includes(path));
	};
	const reached = new Set<string>();
	const waiting = [start.fileName];
	for (let name = waiting.pop(); name; name = waiting.pop()) {
		const file = bundle[name];
		if (!file || reached.has(name) || /\.(?:woff2?|map)$/.test(name)) continue;
		reached.add(name);
		if (file.type === 'chunk') {
			waiting.push(...file.imports, ...file.dynamicImports.filter((later) => !neverLoaded(later)));
			waiting.push(...(file.viteMetadata?.importedCss ?? []));
			waiting.push(...(file.viteMetadata?.importedAssets ?? []));
		}
		const text = file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : '';
		for (const [mentioned] of text.matchAll(FILE_NAME)) {
			const asset = assets.get(mentioned);
			if (asset && !asset.endsWith('.json')) waiting.push(asset);
		}
	}
	return [...reached].sort();
}

const bytesOf = (file: BuiltFile) => Buffer.byteLength(file.type === 'chunk' ? file.code : file.source);

export function withinLimit(files: readonly string[], bundle: Readonly<Record<string, BuiltFile>>): void {
	const bytes = files.reduce((sum, name) => sum + bytesOf(bundle[name]), 0);
	if (bytes <= MAX_BYTES) return;
	const largest = [...files].sort((a, b) => bytesOf(bundle[b]) - bytesOf(bundle[a])).slice(0, 5);
	throw new Error(`offline-desk-files: ${bytes} bytes, more than ${MAX_BYTES}. Largest: ${largest.join(', ')}`);
}

export function offlineDeskFiles(): Plugin {
	let files: string[] | undefined;
	return {
		name: 'v10r:offline-desk-files',
		apply: 'build',
		sharedDuringBuild: true,
		generateBundle: {
			order: 'post',
			handler(_options, bundle) {
				if (this.environment.name !== 'client') return;
				files = filesReachedFrom(PAGE, bundle as Record<string, BuiltFile>);
				withinLimit(files, bundle as Record<string, BuiltFile>);
			},
		},
		load(id) {
			if (this.environment.name !== 'serviceWorker' || !id.endsWith(LIST_MODULE)) return;
			if (!files) throw new Error('offline-desk-files: the service worker is built before the client');
			return `export const OFFLINE_DESK_FILES = ${JSON.stringify(files)};`;
		},
	};
}
