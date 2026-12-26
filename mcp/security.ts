/**
 * Path containment and bounded excerpt reading for get_file_excerpt.
 * The container mount is already read-only and network-less; these checks add
 * traversal/symlink containment and a secret denylist on top. Client-supplied
 * roots are advisory in MCP — the server owns this boundary.
 */
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, resolve, sep } from 'node:path';
import {
	type DirectoryListing,
	type ExcerptRequest,
	MAX_LISTED_FILES,
	type RenderedExcerpt,
	renderDirectory,
	renderExcerpt,
	splitFragment,
} from '../pattern-library/excerpt.ts';

export const DEFAULT_ROOT = process.env.V10R_ROOT ?? '/v10r';
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const DENY_SEGMENTS = ['.git', 'node_modules', '.svelte-kit'];
const DENY_NAME_PATTERNS = [
	/^\.env(\..*)?$/i,
	/\.pem$/i,
	/\.key$/i,
	/secret/i,
	/credential/i,
	/^settings\.local\.json$/i,
];

type SafePath = { ok: true; abs: string } | { ok: false; reason: string };

export function resolveSafe(userPath: string, root: string = DEFAULT_ROOT): SafePath {
	if (typeof userPath !== 'string' || userPath.trim().length === 0) {
		return { ok: false, reason: 'path must be a non-empty repo-relative string like "src/lib/server/ai/guard.ts".' };
	}
	if (isAbsolute(userPath)) {
		return { ok: false, reason: `absolute paths are rejected — pass a repo-relative path (got '${userPath}').` };
	}
	const segments = userPath.split(/[\\/]+/);
	for (const segment of segments) {
		if (DENY_SEGMENTS.includes(segment) || DENY_NAME_PATTERNS.some((pattern) => pattern.test(segment))) {
			return {
				ok: false,
				reason: `path segment '${segment}' is denied (secrets, VCS, and dependency dirs are off-limits).`,
			};
		}
	}
	let realRoot: string;
	let abs: string;
	try {
		realRoot = realpathSync(root);
		abs = realpathSync(resolve(root, userPath));
	} catch {
		return {
			ok: false,
			reason: `'${userPath}' does not exist in the repo. Check the path against get_pattern output.`,
		};
	}
	if (abs !== realRoot && !abs.startsWith(realRoot + sep)) {
		return { ok: false, reason: `'${userPath}' escapes the repo root — traversal is rejected.` };
	}
	return { ok: true, abs };
}

const isDenied = (name: string) =>
	name.startsWith('.') || DENY_SEGMENTS.includes(name) || DENY_NAME_PATTERNS.some((pattern) => pattern.test(name));

export function filesUnder(directory: string, root: string = DEFAULT_ROOT): string[] {
	return readdirSync(resolve(root, directory), { withFileTypes: true })
		.filter((entry) => !isDenied(entry.name))
		.flatMap((entry) => {
			const path = `${directory}/${entry.name}`;
			if (entry.isDirectory()) return filesUnder(path, root);
			return entry.isFile() ? [path] : [];
		})
		.sort();
}

export function directoryListing(directory: string, root: string = DEFAULT_ROOT): DirectoryListing {
	const files = filesUnder(directory, root);
	return { total: files.length, files: files.slice(0, MAX_LISTED_FILES) };
}

/** `requested` may carry the `#fragment` cards print; it is the request's section unless one is given. */
export function readExcerpt(
	requested: string,
	request: ExcerptRequest = {},
	root: string = DEFAULT_ROOT,
): RenderedExcerpt | { ok: true; text: string } | { ok: false; reason: 'unreadable'; text: string } {
	const { file: userPath, fragment } = splitFragment(typeof requested === 'string' ? requested : '');
	const safe = resolveSafe(userPath, root);
	if (!safe.ok) {
		return { ok: false, reason: 'unreadable', text: safe.reason };
	}
	const stats = statSync(safe.abs);
	if (stats.isDirectory()) {
		const directory = userPath.replace(/\/+$/, '');
		return { ok: true, text: renderDirectory(directory, directoryListing(directory, root)) };
	}
	if (stats.size > MAX_FILE_BYTES) {
		return {
			ok: false,
			reason: 'unreadable',
			text: `'${userPath}' is ${stats.size} bytes — too large to excerpt (limit 2MB).`,
		};
	}
	const raw = readFileSync(safe.abs);
	if (raw.subarray(0, 8192).includes(0)) {
		return { ok: false, reason: 'unreadable', text: `'${userPath}' looks binary — excerpts are text-only.` };
	}
	return renderExcerpt(userPath, raw.toString('utf8'), { ...request, section: request.section ?? fragment });
}
