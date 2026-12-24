import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const DOCS = join(process.cwd(), 'docs');
const OUTSIDE_THE_MANIFEST = new Set(['afs']);
const GENERATED = new Set(['pattern-library']);

function directoriesUnder(dir: string): string[] {
	const children = readdirSync(dir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => join(dir, entry.name))
		.filter((path) => !OUTSIDE_THE_MANIFEST.has(relative(DOCS, path)) && !GENERATED.has(relative(DOCS, path)));
	return [dir, ...children.flatMap(directoriesUnder)];
}

const directories = directoriesUnder(DOCS);
const isDraft = (path: string) => /^---\n(?:.*\n)*?draft: true\n(?:.*\n)*?---\n/.test(readFileSync(path, 'utf8'));
const slug = (path: string) => relative(process.cwd(), path);

function linkTargets(hub: string): Set<string> {
	const targets = new Set<string>();
	for (const [, href] of readFileSync(hub, 'utf8').matchAll(/\]\(([^)\s#]+)[^)]*\)/g)) {
		if (/^[a-z]+:/.test(href)) continue;
		const target = join(dirname(hub), href);
		if (!existsSync(target)) continue;
		targets.add(statSync(target).isDirectory() ? join(target, 'README.md') : target);
	}
	return targets;
}

describe('docs directory hubs', () => {
	it('gives every docs directory a README hub', () => {
		expect(directories.length).toBeGreaterThan(20);
		expect(directories.filter((dir) => !existsSync(join(dir, 'README.md'))).map(slug)).toEqual([]);
	});

	it('opens every hub with an intro and gives it a table', () => {
		const bare = directories.filter((dir) => {
			const lines = readFileSync(join(dir, 'README.md'), 'utf8').split('\n');
			const intro = lines.find((line) => line.trim() !== '' && !line.startsWith('#') && !line.startsWith('---'));
			return !intro || intro.startsWith('|') || !lines.some((line) => /^\|[\s:|-]+\|$/.test(line.trim()));
		});
		expect(bare.map(slug)).toEqual([]);
	});

	it('routes every published file and subdirectory from the hub of its own directory', () => {
		const unrouted = directories.flatMap((dir) => {
			const hub = join(dir, 'README.md');
			const linked = linkTargets(hub);
			return readdirSync(dir, { withFileTypes: true })
				.map((entry) => (entry.isDirectory() ? join(dir, entry.name, 'README.md') : join(dir, entry.name)))
				.filter((path) => path !== hub && path.endsWith('.md') && existsSync(path))
				.filter((path) => !linked.has(path) && !isDraft(path));
		});
		expect(unrouted.map(slug)).toEqual([]);
	});
});
