import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { listPublishablePaths, readCheckoutFiles, requireCheckoutRoot } from './checkout-files.ts';
import {
	applyExceptions,
	EXCEPTIONS_FILE,
	type ExceptionOutcome,
	NO_EXCEPTIONS,
	parseExceptions,
} from './going-public-exceptions.ts';
import type { FindingKind, GoingPublicFinding } from './going-public-finding.ts';
import { findIdentityTraces, findTracesInBinary } from './identity-traces.ts';
import {
	carriesLicenceTag,
	findFilesWithoutLicence,
	isReuseManifest,
	type LicenceStatement,
} from './licence-coverage.ts';
import {
	findPrivateRepositories,
	findRepositoryLinks,
	type LookUpVisibility,
	type RepositoryLink,
} from './repository-links.ts';
import { findSecrets } from './secret-scan.ts';

export const LARGE_FILE_BYTES = 5 * 1024 * 1024;

const ENVIRONMENT_FILE = /^(?:\.env(?:\..+)?|.+\.env|\.envrc|\.netrc|\.pgpass|\.pypirc|\.htpasswd)$/i;
const ENVIRONMENT_TEMPLATE = /\.(?:example|sample|template|placeholder|dist)$/i;
const KEY_FILE = /^(?:id_(?:rsa|dsa|ecdsa|ed25519)|.+\.(?:key|p12|pfx|jks|keystore|ppk|kdbx))$/i;

export interface GoingPublicReport extends ExceptionOutcome {
	filesRead: number;
}

function findByName(path: string): GoingPublicFinding[] {
	const name = posix.basename(path);
	const named = (kind: FindingKind, rule: string) => [{ kind, path, line: null, rule }];
	if (ENVIRONMENT_FILE.test(name) && !ENVIRONMENT_TEMPLATE.test(name)) {
		return named('environment-file', 'local-settings');
	}
	return KEY_FILE.test(name) ? named('private-key', 'key-file') : [];
}

export async function checkGoingPublic(
	checkout: string,
	{ lookUp, exceptionsFile }: { lookUp: LookUpVisibility; exceptionsFile?: string },
): Promise<GoingPublicReport> {
	const root = requireCheckoutRoot(checkout);
	const exceptionsPath = exceptionsFile ?? join(root, EXCEPTIONS_FILE);
	const exceptions =
		exceptionsFile || existsSync(exceptionsPath)
			? parseExceptions(readFileSync(exceptionsPath, 'utf-8'))
			: NO_EXCEPTIONS;

	const paths = listPublishablePaths(root);
	if (paths.length === 0) throw new Error('the checkout has no files to check');

	const findings: GoingPublicFinding[] = [];
	const links: RepositoryLink[] = [];
	const taggedPaths = new Set<string>();
	const reuseManifests: LicenceStatement[] = [];
	const needLicence: string[] = [];

	for (const file of readCheckoutFiles(root, paths)) {
		const { path } = file;
		findings.push(...findByName(path));
		if (file.bytes > LARGE_FILE_BYTES) findings.push({ kind: 'large-file', path, line: null, rule: 'over-5-mib' });
		if (file.content === 'unread') {
			findings.push({ kind: 'unread', path, line: null, rule: file.reason });
			continue;
		}
		if (file.content !== 'link' && file.bytes > 0) needLicence.push(path);
		if (file.content === 'binary') {
			findings.push(...findTracesInBinary(path, file.text));
			continue;
		}
		findings.push(...(await findSecrets(path, file.text)), ...findIdentityTraces(path, file.text));
		if (path !== EXCEPTIONS_FILE) links.push(...findRepositoryLinks(path, file.text));
		if (carriesLicenceTag(file.text)) taggedPaths.add(path);
		if (isReuseManifest(path)) reuseManifests.push({ path, text: file.text });
	}

	const declaredPublic = new Set(exceptions.publicRepositories.map(({ repository }) => repository));
	findings.push(
		...(await findPrivateRepositories(
			links.filter(({ repository }) => !declaredPublic.has(repository)),
			lookUp,
		)),
		...findFilesWithoutLicence(needLicence, taggedPaths, reuseManifests).map((path) => ({
			kind: 'missing-licence' as const,
			path,
			line: null,
			rule: 'no-licence-statement',
		})),
	);

	return { filesRead: paths.length, ...applyExceptions(findings, exceptions) };
}
