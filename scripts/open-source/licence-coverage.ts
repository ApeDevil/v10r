import { posix } from 'node:path';
import { parse } from 'smol-toml';
import * as v from 'valibot';
import { matchesPathGlob } from './path-glob.ts';

const LICENCE_FILE = /^(?:licen[cs]e|copying|unlicense)(?:[.-].*)?$/i;
const LICENCE_TAG = /SPDX-License-Identifier:\s*[\w(]/;
const LICENCE_TEXTS = /(?:^|\/)LICENSES\//;

const OneOrMany = v.pipe(
	v.union([v.string(), v.array(v.string())]),
	v.transform((value) => [value].flat()),
);
const ReuseManifestSchema = v.object({
	annotations: v.optional(
		v.array(v.object({ path: OneOrMany, 'SPDX-License-Identifier': v.optional(OneOrMany, []) })),
		[],
	),
});

export interface LicenceStatement {
	path: string;
	text: string;
}

export const isReuseManifest = (path: string) => posix.basename(path) === 'REUSE.toml';
export const carriesLicenceTag = (text: string) => LICENCE_TAG.test(text);

const statesALicence = (path: string) =>
	LICENCE_FILE.test(posix.basename(path)) ||
	LICENCE_TEXTS.test(path) ||
	isReuseManifest(path) ||
	path.endsWith('.license');

function annotatedBy({ path: manifestPath, text }: LicenceStatement): (path: string) => boolean {
	const folder = posix.dirname(manifestPath);
	const globs = v
		.parse(ReuseManifestSchema, parse(text))
		.annotations.filter((annotation) => annotation['SPDX-License-Identifier'].length > 0)
		.flatMap((annotation) => annotation.path);
	return (path) => {
		const relative = folder === '.' ? path : path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : null;
		return relative !== null && globs.some((glob) => matchesPathGlob(glob, relative));
	};
}

export function findFilesWithoutLicence(
	paths: string[],
	taggedPaths: ReadonlySet<string>,
	reuseManifests: LicenceStatement[],
): string[] {
	const published = new Set(paths);
	const licensedPerFile = paths.some((path) => LICENCE_TEXTS.test(path) || isReuseManifest(path));
	const licensedFolders = new Set(
		paths
			.filter((path) => LICENCE_FILE.test(posix.basename(path)) && !LICENCE_TEXTS.test(path))
			.map((path) => posix.dirname(path))
			.filter((folder) => !(licensedPerFile && folder === '.')),
	);
	const annotations = reuseManifests.map(annotatedBy);

	const inLicensedFolder = (path: string) => {
		for (let folder = posix.dirname(path); ; folder = posix.dirname(folder)) {
			if (licensedFolders.has(folder)) return true;
			if (folder === '.') return false;
		}
	};
	return paths.filter(
		(path) =>
			!(
				statesALicence(path) ||
				taggedPaths.has(path) ||
				published.has(`${path}.license`) ||
				annotations.some((covers) => covers(path)) ||
				inLicensedFolder(path)
			),
	);
}
