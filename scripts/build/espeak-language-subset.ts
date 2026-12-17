/**
 * The eSpeak NG data a provisioned voice needs, and nothing more.
 *
 * `@diffusionstudio/piper-wasm` ships Piper's phonemizer with eSpeak NG's data for every language
 * it knows: one 18 MB package (`piper_phonemize.data`) whose file list is written into the loader
 * (`loadPackage({ files, remote_package_size })` in `piper_phonemize.js`). A curated voice speaks
 * one language, so the build keeps the shared phoneme tables and that language's dictionary and
 * definition, about 0.7 MB for German.
 *
 * Two hooks, one list. `transform` rewrites the loader's file list to the kept files at their new
 * offsets; it runs in the client and the worker builds alike. `load` serves the kept bytes as an
 * asset of their own (`virtual:espeak-ng-data/<language>`, default export: its URL and exact size),
 * emitted in a build. The dev server pre-bundles the loader before any transform can see it, so it keeps the full
 * list and answers `/@espeak-ng-data/` with the full package.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';

const PACKAGE_LOADER = '/node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.js';
const VIRTUAL_PREFIX = 'virtual:espeak-ng-data/';
const RESOLVED_PREFIX = '\0espeak-ng-data:';
const DEV_PATH = '/@espeak-ng-data/';
const PHONEME_TABLES = ['phondata', 'phonindex', 'phontab', 'intonations'];

interface PackagedFile {
	filename: string;
	start: number;
	end: number;
	audio?: number;
}

interface PackageMetadata {
	files: PackagedFile[];
	remote_package_size: number;
}

export interface LanguageSubset {
	metadata: PackageMetadata;
	bytes: Uint8Array;
}

const LOAD_PACKAGE = /loadPackage\((\{"files":\[.*?\],"remote_package_size":\d+\})\)/s;

function keeps(language: string): (filename: string) => boolean {
	const kept = new Set([
		...PHONEME_TABLES.map((table) => `/espeak-ng-data/${table}`),
		`/espeak-ng-data/${language}_dict`,
	]);
	const definition = new RegExp(`^/espeak-ng-data/lang/[a-z]+/${language}$`);
	return (filename) => kept.has(filename) || definition.test(filename);
}

export function languageSubset(loader: string, data: Uint8Array, language: string): LanguageSubset {
	const match = LOAD_PACKAGE.exec(loader);
	if (!match) throw new Error('piper_phonemize.js: no package metadata found');
	const full = JSON.parse(match[1]) as PackageMetadata;
	if (full.remote_package_size !== data.byteLength) throw new Error('piper_phonemize.data does not match its loader');
	const kept = full.files.filter((file) => keeps(language)(file.filename));
	const needed = [...PHONEME_TABLES, `${language}_dict`];
	for (const name of needed) {
		if (!kept.some((file) => file.filename === `/espeak-ng-data/${name}`)) {
			throw new Error(`eSpeak NG data has no ${name}`);
		}
	}
	const size = kept.reduce((sum, file) => sum + file.end - file.start, 0);
	const bytes = new Uint8Array(size);
	let offset = 0;
	const files = kept.map((file) => {
		const length = file.end - file.start;
		bytes.set(data.subarray(file.start, file.end), offset);
		const placed = { ...file, start: offset, end: offset + length };
		offset += length;
		return placed;
	});
	return { metadata: { files, remote_package_size: size }, bytes };
}

export function espeakLanguageSubset(language: string): Plugin {
	const require = createRequire(import.meta.url);
	const loaderPath = require.resolve('@diffusionstudio/piper-wasm/build/piper_phonemize.js');
	let subset: LanguageSubset | null = null;
	const read = () => {
		subset ??= languageSubset(
			readFileSync(loaderPath, 'utf8'),
			new Uint8Array(readFileSync(loaderPath.replace(/\.js$/, '.data'))),
			language,
		);
		return subset;
	};
	let serving = false;

	return {
		name: 'v10r:espeak-language-subset',
		configureServer(server) {
			serving = true;
			server.middlewares.use(`${DEV_PATH}${language}.data`, (_request, response) => {
				response.setHeader('Content-Type', 'application/octet-stream');
				response.end(readFileSync(loaderPath.replace(/\.js$/, '.data')));
			});
		},
		resolveId(source) {
			return source === `${VIRTUAL_PREFIX}${language}` ? `${RESOLVED_PREFIX}${language}` : null;
		},
		load(id) {
			if (id !== `${RESOLVED_PREFIX}${language}`) return null;
			if (serving) {
				const bytes = readFileSync(loaderPath.replace(/\.js$/, '.data')).byteLength;
				return `export default ${JSON.stringify({ url: `${DEV_PATH}${language}.data`, bytes })};`;
			}
			const { bytes } = read();
			const reference = this.emitFile({
				type: 'asset',
				name: `espeak-ng-data-${language}.data`,
				source: bytes,
			});
			return `export default { url: import.meta.ROLLUP_FILE_URL_${reference}, bytes: ${bytes.byteLength} };`;
		},
		transform(code, id) {
			if (serving || !id.replaceAll('\\', '/').endsWith(PACKAGE_LOADER)) return null;
			const { metadata } = read();
			return { code: code.replace(LOAD_PACKAGE, `loadPackage(${JSON.stringify(metadata)})`), map: null };
		},
	};
}
