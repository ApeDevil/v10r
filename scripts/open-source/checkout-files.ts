import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

const MAX_READ_BYTES = 64 * 1024 * 1024;
const BINARY_PROBE_BYTES = 8192;

export type CheckoutFile = { path: string; bytes: number } & (
	| { content: 'text'; text: string }
	| { content: 'binary'; text: string }
	| { content: 'link'; text: string }
	| { content: 'unread'; reason: 'missing' | 'not-a-file' | 'too-large' | 'unreadable' }
);

function git(checkout: string, args: string[]): string {
	return execFileSync('git', ['-c', 'core.fsmonitor=false', '-C', checkout, ...args], {
		encoding: 'utf-8',
		maxBuffer: 256 * 1024 * 1024,
		stdio: ['ignore', 'pipe', 'pipe'],
		env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
	});
}

function decode(bytes: Buffer): { content: 'text' | 'binary'; text: string } {
	if (bytes[0] === 0xff && bytes[1] === 0xfe) return { content: 'text', text: bytes.toString('utf16le') };
	if (bytes[0] === 0xfe && bytes[1] === 0xff) {
		const evenLength = bytes.subarray(0, bytes.length - (bytes.length % 2));
		return { content: 'text', text: Buffer.from(evenLength).swap16().toString('utf16le') };
	}
	if (bytes.subarray(0, BINARY_PROBE_BYTES).includes(0)) return { content: 'binary', text: bytes.toString('latin1') };
	return { content: 'text', text: bytes.toString('utf-8') };
}

function readCheckoutFile(checkout: string, path: string): CheckoutFile {
	const absolute = join(checkout, path);
	const stats = lstatSync(absolute, { throwIfNoEntry: false });
	if (!stats) return { path, bytes: 0, content: 'unread', reason: 'missing' };
	if (stats.isSymbolicLink()) return { path, bytes: stats.size, content: 'link', text: readlinkSync(absolute) };
	if (!stats.isFile()) return { path, bytes: 0, content: 'unread', reason: 'not-a-file' };
	if (stats.size > MAX_READ_BYTES) return { path, bytes: stats.size, content: 'unread', reason: 'too-large' };
	try {
		return { path, bytes: stats.size, ...decode(readFileSync(absolute)) };
	} catch {
		return { path, bytes: stats.size, content: 'unread', reason: 'unreadable' };
	}
}

export function requireCheckoutRoot(checkout: string): string {
	const root = git(checkout, ['rev-parse', '--show-toplevel']).replace(/\r?\n$/, '');
	if (realpathSync(root) !== realpathSync(checkout)) {
		throw new Error('the path is a folder inside a checkout; pass the top folder of the repository');
	}
	return realpathSync(root);
}

export function listPublishablePaths(checkout: string): string[] {
	const listed = git(checkout, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
	return [...new Set(listed.split('\0').filter(Boolean))].sort();
}

export function* readCheckoutFiles(checkout: string, paths: string[]): Generator<CheckoutFile> {
	for (const path of paths) yield readCheckoutFile(checkout, path);
}
