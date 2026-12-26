import { describe, expect, it } from 'vitest';
import { PATTERNS } from '#lib/server/patterns/index.ts';
import { deriveCitedDirectories, deriveExcerptAllowlist, excerptPath, isFileRef } from './allowlist';
import {
	CITED_DIRECTORIES,
	EXCERPT_ALLOWLIST,
	isAllowlisted,
	readAllowlistedExcerpt,
	SNAPSHOT_MATCHES_REGISTRY,
	SNAPSHOT_PATHS,
} from './excerpts';

describe('EXCERPT_ALLOWLIST', () => {
	it('is non-empty and contains only registry-referenced repo-relative file paths', () => {
		expect(EXCERPT_ALLOWLIST.size).toBeGreaterThan(0);
		for (const path of EXCERPT_ALLOWLIST) {
			expect(path.startsWith('/')).toBe(false);
			expect(path).not.toMatch(/\.env|\.pem|\.key|secret|credential|node_modules|\.git/i);
		}
	});

	it('matches the pure derivation from the registry (no drift within the bundle)', () => {
		expect([...EXCERPT_ALLOWLIST].sort()).toEqual(deriveExcerptAllowlist());
	});

	it('holds every file any card names, index cards included', () => {
		for (const pattern of PATTERNS) {
			for (const ref of [...pattern.docs, ...pattern.code].filter(isFileRef)) {
				expect(readAllowlistedExcerpt(excerptPath(ref.path)).ok, `${pattern.id}: ${ref.path}`).toBe(true);
			}
		}
	});

	it('answers every directory a card names with its files', () => {
		for (const path of deriveCitedDirectories()) {
			const answer = readAllowlistedExcerpt(path);
			expect(answer.ok, path).toBe(true);
			expect(answer.text).toContain(`# ${path}/ (directory`);
		}
	});

	it('serves the files of a cited directory up to the size limit and names where the rest are', () => {
		const large = readAllowlistedExcerpt('src/lib/server');
		expect(large.text).toMatch(/too large to serve/);
		for (const directory of CITED_DIRECTORIES.values()) {
			if (!directory.served) continue;
			expect(directory.files.length).toBe(directory.total);
			expect(directory.files.some((path) => readAllowlistedExcerpt(path).ok)).toBe(true);
		}
	});

	it('lets an agent read all of "Toasts" from the server alone', () => {
		const toasts = PATTERNS.find((pattern) => pattern.id === 'toasts');
		const cited = (toasts?.code ?? []).map((ref) => excerptPath(ref.path));
		const read = cited.flatMap((path) => CITED_DIRECTORIES.get(path)?.files ?? [path]);
		expect(read).toContain('src/lib/components/composites/toast/ToastContainer.svelte');
		for (const path of read) expect(readAllowlistedExcerpt(path).ok, path).toBe(true);
	});
});

describe('build-time snapshot integrity', () => {
	it('carries the digest of the registry this build serves (R-10: one identity, not a version)', () => {
		expect(SNAPSHOT_MATCHES_REGISTRY).toBe(true);
	});

	it('every allowlisted path is captured in the bundled snapshot', () => {
		for (const path of EXCERPT_ALLOWLIST) {
			expect(SNAPSHOT_PATHS.has(path), `snapshot missing ${path}`).toBe(true);
		}
	});

	it('the snapshot contains no path outside the allowlist', () => {
		for (const path of SNAPSHOT_PATHS) {
			expect(isAllowlisted(path)).toBe(true);
		}
	});
});

describe('readAllowlistedExcerpt (served from the bundled snapshot, not the filesystem)', () => {
	it('reads an allowlisted file from the snapshot', () => {
		const path = [...SNAPSHOT_PATHS][0];
		expect(path).toBeTruthy();
		const result = readAllowlistedExcerpt(path, { startLine: 1, lineCount: 5 });
		expect(result.ok).toBe(true);
		expect(result.text).toMatch(/lines 1-/);
	});

	it('rejects a real repo file that is NOT on the allowlist', () => {
		expect(isAllowlisted('package.json')).toBe(false);
		const result = readAllowlistedExcerpt('package.json');
		expect(result.ok).toBe(false);
		expect(result.text).toMatch(/not an allowlisted file/);
	});

	it('rejects secret-looking paths even if crafted', () => {
		expect(readAllowlistedExcerpt('.env').ok).toBe(false);
		expect(readAllowlistedExcerpt('secrets/keys.pem').ok).toBe(false);
	});

	it('rejects absolute paths', () => {
		const result = readAllowlistedExcerpt('/etc/passwd');
		expect(result.ok).toBe(false);
		expect(result.text).toMatch(/absolute paths are rejected/);
	});

	it('rejects traversal outside the repo', () => {
		expect(readAllowlistedExcerpt('../../../../etc/passwd').ok).toBe(false);
	});

	it('bounds the number of lines returned', () => {
		const path = [...SNAPSHOT_PATHS][0];
		const result = readAllowlistedExcerpt(path, { startLine: 1, lineCount: 10_000 });
		expect(result.ok).toBe(true);
		// header + at most MAX_LINES(250) content lines
		expect(result.text.split('\n').length).toBeLessThanOrEqual(251);
	});
});
