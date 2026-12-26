/**
 * Encodings are estimates from the build, never observations: `gzip` is the gzip size of the file
 * (the edge compresses these types), `identity` the file itself (already compressed), `unknown` a
 * compressible binary whose edge encoding nobody observed. Where the encoding is unknown, the
 * transfer bound is the decoded size.
 */

import type { ByteClass } from '#lib/ced/movement-census.ts';

export type TransferEncoding = 'gzip' | 'identity' | 'unknown';
export type ServedFileCaching = 'immutable' | 'revalidated';

export interface ServedFileClass {
	byteClass: ByteClass;
	encoding: TransferEncoding;
	cache: ServedFileCaching;
}

const BY_EXTENSION: Readonly<Record<string, { byteClass: ByteClass; encoding: TransferEncoding }>> = {
	js: { byteClass: 'script', encoding: 'gzip' },
	mjs: { byteClass: 'script', encoding: 'gzip' },
	wasm: { byteClass: 'script', encoding: 'unknown' },
	css: { byteClass: 'style', encoding: 'gzip' },
	html: { byteClass: 'document', encoding: 'gzip' },
	md: { byteClass: 'document', encoding: 'gzip' },
	txt: { byteClass: 'document', encoding: 'gzip' },
	xml: { byteClass: 'document', encoding: 'gzip' },
	json: { byteClass: 'data', encoding: 'gzip' },
	webmanifest: { byteClass: 'data', encoding: 'gzip' },
	woff2: { byteClass: 'font', encoding: 'identity' },
	woff: { byteClass: 'font', encoding: 'identity' },
	png: { byteClass: 'image', encoding: 'identity' },
	jpg: { byteClass: 'image', encoding: 'identity' },
	jpeg: { byteClass: 'image', encoding: 'identity' },
	webp: { byteClass: 'image', encoding: 'identity' },
	avif: { byteClass: 'image', encoding: 'identity' },
	gif: { byteClass: 'image', encoding: 'identity' },
	svg: { byteClass: 'image', encoding: 'gzip' },
	ico: { byteClass: 'icon', encoding: 'unknown' },
	glb: { byteClass: 'model', encoding: 'unknown' },
	gltf: { byteClass: 'model', encoding: 'gzip' },
	data: { byteClass: 'model', encoding: 'unknown' },
};

const EXTENSIONLESS_DATA = /^api\//;

const ICON_PATH = /^(favicon[^/]*|icons\/[^/]+)$/;

/** Classifies one file by its path relative to the static output root; an unknown kind throws. */
export function classifyServedFile(path: string): ServedFileClass {
	const cache: ServedFileCaching = path.startsWith('_app/immutable/') ? 'immutable' : 'revalidated';
	const name = path.slice(path.lastIndexOf('/') + 1);
	const dot = name.lastIndexOf('.');
	if (dot < 0) {
		if (EXTENSIONLESS_DATA.test(path)) return { byteClass: 'data', encoding: 'gzip', cache };
		throw new Error(`Served file ${path} has no extension and no declared class (served-file-class.ts)`);
	}
	const kind = BY_EXTENSION[name.slice(dot + 1).toLowerCase()];
	if (!kind) throw new Error(`Served file ${path} is of a kind no byte class declares (served-file-class.ts)`);
	if (ICON_PATH.test(path)) return { byteClass: 'icon', encoding: kind.encoding, cache };
	return { ...kind, cache };
}

export interface MeasuredFile {
	path: string;
	decodedBytes: number;
	gzipBytes: number;
}

export interface ClassInventory {
	byteClass: ByteClass;
	files: number;
	decodedKb: number;
	/** Encoded total, or `null` when some file's encoding is unknown. */
	encodedKb: number | null;
	/** Encoded where known, decoded where not: what the wire carries at most. */
	transferKb: number;
	immutableKb: number;
	revalidatedKb: number;
	largest: { path: string; transferKb: number } | null;
}

const kb = (bytes: number) => Math.round((bytes / 1024) * 10) / 10;

export function transferBytes(file: MeasuredFile, encoding: TransferEncoding): number {
	if (encoding === 'gzip') return file.gzipBytes;
	return file.decodedBytes;
}

/** Every served file summed into its byte class, once; classes with no file are absent. */
export function inventoryByClass(files: readonly MeasuredFile[]): ClassInventory[] {
	const lines = new Map<
		ByteClass,
		{
			files: number;
			decoded: number;
			encoded: number;
			known: boolean;
			transfer: number;
			immutable: number;
			largest: { path: string; bytes: number } | null;
		}
	>();
	for (const file of files) {
		const { byteClass, encoding, cache } = classifyServedFile(file.path);
		const line = lines.get(byteClass) ?? {
			files: 0,
			decoded: 0,
			encoded: 0,
			known: true,
			transfer: 0,
			immutable: 0,
			largest: null,
		};
		const transfer = transferBytes(file, encoding);
		line.files++;
		line.decoded += file.decodedBytes;
		line.transfer += transfer;
		if (encoding === 'unknown') line.known = false;
		else line.encoded += transfer;
		if (cache === 'immutable') line.immutable += transfer;
		if (!line.largest || transfer > line.largest.bytes) line.largest = { path: file.path, bytes: transfer };
		lines.set(byteClass, line);
	}
	return [...lines.entries()].map(([byteClass, line]) => ({
		byteClass,
		files: line.files,
		decodedKb: kb(line.decoded),
		encodedKb: line.known ? kb(line.encoded) : null,
		transferKb: kb(line.transfer),
		immutableKb: kb(line.immutable),
		revalidatedKb: kb(line.transfer - line.immutable),
		largest: line.largest ? { path: line.largest.path, transferKb: kb(line.largest.bytes) } : null,
	}));
}

export interface FontFace {
	family: string;
	subset: string;
	file: string;
}

/** The `@font-face` rules of a built stylesheet that fetch a file; faces inlined as `data:` travel in the stylesheet. */
export function fontFaces(css: string): FontFace[] {
	const faces: FontFace[] = [];
	for (const rule of css.matchAll(/@font-face\{([^}]*)\}/g)) {
		if (!/url\((?!data:)/.test(rule[1])) continue;
		const family = rule[1].match(/font-family:\s*"?([^;"]+)"?;/)?.[1]?.trim();
		const file = rule[1].match(/url\((?:[^)]*\/)?([^)/]+\.woff2?)\)/)?.[1];
		if (!family || !file) throw new Error(`Unreadable @font-face rule: ${rule[0].slice(0, 120)}`);
		const subset = file.match(/-(latin-ext|latin|cyrillic-ext|cyrillic|greek-ext|greek|vietnamese)-/)?.[1];
		if (!subset) throw new Error(`Font file ${file} names no known subset`);
		faces.push({ family, subset, file });
	}
	return faces;
}

export interface FontStyle {
	name: string;
	families: string[];
}

/**
 * The most font bytes one page view can fetch: for each style and each locale, every face of the
 * style's families whose subset the locale's text can need. An upper bound, because a browser
 * fetches a face only when its unicode range meets the page's text.
 */
export function fontViewBytes(
	faces: readonly FontFace[],
	sizes: ReadonlyMap<string, number>,
	styles: readonly FontStyle[],
	localeSubsets: Readonly<Record<string, readonly string[]>>,
): { bytes: number; style: string; locale: string } {
	let worst = { bytes: 0, style: 'none', locale: 'none' };
	for (const style of styles) {
		for (const [locale, subsets] of Object.entries(localeSubsets)) {
			let bytes = 0;
			for (const face of faces) {
				if (!style.families.includes(face.family) || !subsets.includes(face.subset)) continue;
				const size = sizes.get(face.file);
				if (size === undefined) throw new Error(`Font face ${face.file} is declared but not in the build`);
				bytes += size;
			}
			if (bytes > worst.bytes) worst = { bytes, style: style.name, locale };
		}
	}
	return worst;
}
