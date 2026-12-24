import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { headingAnchors } from './heading-anchors.server';

describe('headingAnchors', () => {
	it('matches the rendered ids, including the cases a hand-written slugger gets wrong', () => {
		const anchors = headingAnchors(
			[
				'---',
				'title: "x"',
				'---',
				'# Truth',
				'## Source-of-truth gate',
				'## Singleflight / stampede protection',
				'## The `derivation_key` column',
				'## Données & café',
				'## Overview',
				'## Overview',
				'```md',
				'## not a heading',
				'```',
			].join('\n'),
		);
		expect([...anchors]).toEqual([
			'truth',
			'source-of-truth-gate',
			'singleflight--stampede-protection',
			'the-derivation_key-column',
			'données--café',
			'overview',
			'overview-1',
		]);
	});
});

const TITLE_LINE = /^\s*#\s+.+\n+/;

function unresolvedFragments(refs: readonly string[], read: (path: string) => string): string[] {
	const anchors = new Map(
		[...new Set(refs.map((ref) => ref.split('#')[0]))].map((path) => [
			path,
			headingAnchors(read(path).replace(TITLE_LINE, '')),
		]),
	);
	return refs.filter((ref) => {
		const [path, fragment] = ref.split('#');
		return !anchors.get(path)?.has(fragment);
	});
}

describe('registry deep links', () => {
	const registry: { patterns: { docs: { path: string }[] }[] } = JSON.parse(
		readFileSync(join(process.cwd(), 'pattern-library/registry.json'), 'utf8'),
	);
	const refs = registry.patterns
		.flatMap((pattern) => pattern.docs.map((doc) => doc.path))
		.filter((path) => path.includes('#'));

	it('each names a heading left on the page once its title line moves to the page header', () => {
		expect(refs.length).toBeGreaterThan(0);
		expect(unresolvedFragments(refs, (path) => readFileSync(join(process.cwd(), path), 'utf8'))).toEqual([]);
	}, 15_000);

	it('reports a renamed heading and a link to the title', () => {
		const page = () => '# Truth\n\n## One owner\n';
		expect(unresolvedFragments(['a.md#one-owner', 'a.md#one-authority', 'a.md#truth'], page)).toEqual([
			'a.md#one-authority',
			'a.md#truth',
		]);
	});
});
