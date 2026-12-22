import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SIGNATURE_FILE } from './signature.ts';

export const INTEGRITY_FORMAT = 'v10r-patterns-local/integrity@1';
export const INTEGRITY_FILE = 'integrity.json';

export interface PackageFileRecord {
	path: string;
	bytes: number;
	sha256: string;
}

export interface PackageIntegrity {
	format: typeof INTEGRITY_FORMAT;
	name: string;
	version: string;
	snapshot: { registryDigest: string; tools: string[] };
	files: PackageFileRecord[];
}

export type PackageVerdict = { ok: true; integrity: PackageIntegrity; digest: string } | { ok: false; reason: string };

export function contentDigest(content: Uint8Array | string): string {
	return createHash('sha256').update(content).digest('hex');
}

export function fileRecord(path: string, content: Uint8Array): PackageFileRecord {
	return { path, bytes: content.byteLength, sha256: contentDigest(content) };
}

function readIntegrity(raw: Buffer): PackageIntegrity | null {
	try {
		const parsed = JSON.parse(raw.toString('utf8')) as PackageIntegrity;
		if (parsed.format !== INTEGRITY_FORMAT || !Array.isArray(parsed.files)) return null;
		const wellFormed = parsed.files.every(
			(file) =>
				typeof file.path === 'string' &&
				!file.path.includes('/') &&
				!file.path.includes('\\') &&
				file.path !== INTEGRITY_FILE &&
				file.path !== SIGNATURE_FILE &&
				/^[0-9a-f]{64}$/.test(file.sha256) &&
				Number.isInteger(file.bytes),
		);
		return wellFormed ? parsed : null;
	} catch {
		return null;
	}
}

export function verifyPackage(dir: string, trustedDigest: string): PackageVerdict {
	let raw: Buffer;
	try {
		raw = readFileSync(join(dir, INTEGRITY_FILE));
	} catch {
		return { ok: false, reason: `${INTEGRITY_FILE} is missing` };
	}
	const digest = contentDigest(raw);
	if (digest !== trustedDigest.toLowerCase()) {
		return { ok: false, reason: `${INTEGRITY_FILE} digest ${digest} is not the trusted ${trustedDigest}` };
	}
	const integrity = readIntegrity(raw);
	if (integrity === null) return { ok: false, reason: `${INTEGRITY_FILE} is not a ${INTEGRITY_FORMAT} manifest` };
	const expected = new Set([INTEGRITY_FILE, SIGNATURE_FILE, ...integrity.files.map((file) => file.path)]);
	const present = readdirSync(dir);
	const unexpected = present.filter((name) => !expected.has(name));
	if (unexpected.length > 0) return { ok: false, reason: `unexpected files: ${unexpected.join(', ')}` };
	for (const file of integrity.files) {
		const path = join(dir, file.path);
		let content: Buffer;
		try {
			if (!statSync(path).isFile()) return { ok: false, reason: `${file.path} is not a regular file` };
			content = readFileSync(path);
		} catch {
			return { ok: false, reason: `${file.path} is missing` };
		}
		if (content.byteLength !== file.bytes || contentDigest(content) !== file.sha256) {
			return { ok: false, reason: `${file.path} does not match its recorded digest` };
		}
	}
	return { ok: true, integrity, digest };
}
