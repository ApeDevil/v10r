/**
 *   NODE_ENV=production bun run build
 *   node --experimental-strip-types scripts/cost/bundle-duplicates/docs-text.ts [output directory] [--json <file>]
 *
 * Which function bundles carry the text of `docs/`, in which chunk, and how much of it is a repeat.
 */
import { createHash } from 'node:crypto';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { bundleBytes, type FunctionBundle, readFunctionBundles } from '../function-bundles.ts';

export const SHORTEST_LINE = 40;
const SMALLEST_REPORTED_SHARE = 0.01;

const withoutEscapes = (text: string) => text.replaceAll('\\', '');
const bytesOf = (text: string) => Buffer.byteLength(text);

export type DocsLines = ReadonlyMap<string, number>;

export function docsLines(documents: readonly string[]): DocsLines {
	const lines = documents.flatMap((text) => text.split('\n')).map((line) => line.trim());
	const recognisable = lines.map(withoutEscapes).filter((line) => line.length >= SHORTEST_LINE);
	return new Map(recognisable.map((line) => [line, bytesOf(line)]));
}

/** Bytes of a chunk's string literals that are whole lines of a document, however the bundler escaped them. */
export function docsBytesIn(chunk: string, lines: DocsLines): number {
	return chunk
		.split(/\\+n|\n/)
		.map((segment) => withoutEscapes(segment.replace(/^(?:\\+t|\s)+/, '')).trim())
		.reduce((sum, segment) => sum + (lines.get(segment) ?? 0), 0);
}

export interface DocsChunk {
	chunk: string;
	bytes: number;
	docsBytes: number;
	deflatedBytes: number;
	bundles: string[];
}

export function docsChunks(bundles: readonly FunctionBundle[], lines: DocsLines): DocsChunk[] {
	const byContent = new Map<string, DocsChunk>();
	for (const bundle of bundles)
		for (const file of bundle.files) {
			if (!file.path.startsWith('.svelte-kit/output/server/') || !file.path.endsWith('.js')) continue;
			const content = readFileSync(join(bundle.directory, file.path));
			const digest = createHash('sha256').update(file.path).update(content).digest('hex');
			const chunk = byContent.get(digest) ?? {
				chunk: basename(file.path),
				bytes: file.bytes,
				docsBytes: docsBytesIn(content.toString(), lines),
				deflatedBytes: deflateRawSync(content, { level: 9 }).length,
				bundles: [],
			};
			chunk.bundles.push(bundle.name);
			byContent.set(digest, chunk);
		}
	const total = [...lines.values()].reduce((sum, bytes) => sum + bytes, 0);
	return [...byContent.values()]
		.filter(({ docsBytes }) => docsBytes > total * SMALLEST_REPORTED_SHARE)
		.sort((a, b) => b.docsBytes * b.bundles.length - a.docsBytes * a.bundles.length);
}

export interface RepeatedContent {
	storedBytes: number;
	distinctBytes: number;
}

export function repeatedContent(bundles: readonly FunctionBundle[]): RepeatedContent {
	const distinct = new Map<string, number>();
	for (const bundle of bundles)
		for (const { path, bytes } of bundle.files)
			distinct.set(
				createHash('sha256')
					.update(readFileSync(join(bundle.directory, path)))
					.digest('hex'),
				bytes,
			);
	return {
		storedBytes: bundles.reduce((sum, bundle) => sum + bundleBytes(bundle), 0),
		distinctBytes: [...distinct.values()].reduce((sum, bytes) => sum + bytes, 0),
	};
}

if (import.meta.main) {
	const jsonAt = process.argv.indexOf('--json');
	const json = jsonAt === -1 ? null : process.argv[jsonAt + 1];
	const output = resolve(
		process.argv.slice(2).find((argument) => !argument.startsWith('--') && argument !== json) ?? '.vercel/output',
	);
	const documents = globSync('docs/**/*.md').map((path) => readFileSync(path, 'utf-8'));
	const lines = docsLines(documents);
	const bundles = readFunctionBundles(output);
	const report = {
		docsSourceBytes: documents.reduce((sum, text) => sum + bytesOf(text), 0),
		recognisableDocsBytes: [...lines.values()].reduce((sum, bytes) => sum + bytes, 0),
		repeated: repeatedContent(bundles),
		bundles: bundles.map((bundle) => ({
			name: bundle.name,
			bytes: bundleBytes(bundle),
			deflatedBytes: bundle.files.reduce((sum, file) => sum + file.deflatedBytes, 0),
		})),
		chunks: docsChunks(bundles, lines),
	};
	console.log(JSON.stringify(report, null, '\t'));
	if (json) writeFileSync(json, `${JSON.stringify(report, null, '\t')}\n`);
}
