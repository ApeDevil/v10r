import { readdir } from 'node:fs/promises';
import { join, posix } from 'node:path';

export interface AssetRecord {
	file: string;
	author: string;
	license: string;
	source: string;
}
export interface AssetOwner {
	module: string;
	assets: AssetRecord[];
}
export type RightsProblem =
	| 'no record'
	| 'several records'
	| 'no file'
	| 'bad record'
	| 'stale exemption'
	| 'second copy';

const PERMISSIVE = ['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'OFL-1.1', 'Unlicense', '0BSD', 'Zlib'];
const COPYLEFT = ['GPL-2.0-only', 'GPL-3.0-only', 'GPL-3.0-or-later', 'LGPL-3.0-only', 'MPL-2.0', 'FAL-1.3'];
const CREATIVE_COMMONS =
	/^(CC0-1\.0|CC-(BY|BY-SA|BY-ND|BY-NC|BY-NC-SA|BY-NC-ND)-(1\.0|2\.0|2\.5|3\.0|4\.0)(-[A-Z]{2,3})?)$/;
const OWN_TERMS = /^LicenseRef-[A-Za-z0-9.-]+$/;
const STATES_RIGHTS =
	/^(credits?|licen[cs]es?|attributions?|authors?|copying|copyright|notice|reuse)([._-].*)?$|\.license$/i;

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const isLicense = (license: string) =>
	[...PERMISSIVE, ...COPYLEFT].includes(license) || CREATIVE_COMMONS.test(license) || OWN_TERMS.test(license);
const isHttps = (source: string) => URL.canParse(source) && new URL(source).protocol === 'https:';

const licenseName = (license: string) => {
	if (/^LicenseRef-Public-?Domain$/i.test(license)) return 'public domain';
	if (license.startsWith('LicenseRef-')) return license.slice('LicenseRef-'.length).replaceAll('-', ' ');
	return license.replace(/^CC-(.+?)-(\d.*)$/, 'CC $1 $2').replace(/^CC0-/, 'CC0 ');
};

function creditLines(owners: AssetOwner[]) {
	return owners
		.flatMap(({ assets }) => assets)
		.map(({ file, author, license, source }) => ({
			file,
			line: `${author} — ${licenseName(license)}`,
			source,
			attribution: license.startsWith('CC-BY'),
		}))
		.sort((a, b) => byName(a.file, b.file));
}

async function checkRights({ folder, owners, own }: { folder: string; owners: AssetOwner[]; own: string[] }) {
	const entries = await readdir(folder, { withFileTypes: true, recursive: true });
	const files = entries
		.filter((entry) => !entry.isDirectory())
		.map((entry) => posix.relative(folder, join(entry.parentPath, entry.name)));
	const records = Map.groupBy(
		owners.flatMap(({ assets }) => assets),
		({ file }) => file,
	);
	if (files.length === 0) throw new Error(`No assets in ${folder}: is this the right folder?`);
	const problems: { file: string; problem: RightsProblem }[] = [];
	const report = (file: string, problem: RightsProblem) => problems.push({ file, problem });
	const present = new Set(files);
	const exempt = new Set(own);
	for (const file of files) {
		if (STATES_RIGHTS.test(posix.basename(file))) report(file, 'second copy');
		else if (!records.has(file) && !exempt.has(file)) report(file, 'no record');
	}
	for (const [file, all] of records) {
		if (!present.has(file)) report(file, 'no file');
		if (all.length > 1) report(file, 'several records');
		if (all.some(({ author, license, source }) => !author.trim() || !isLicense(license) || !isHttps(source)))
			report(file, 'bad record');
	}
	for (const file of exempt) if (!present.has(file) || records.has(file)) report(file, 'stale exemption');
	return { ok: problems.length === 0, problems: problems.sort((a, b) => byName(a.file, b.file)) };
}

export { creditLines as credits, checkRights as check };
