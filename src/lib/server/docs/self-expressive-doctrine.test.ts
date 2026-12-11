import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readSelfExpressiveDoctrine, SELF_EXPRESSIVE_SOURCE } from './self-expressive-doctrine';

const canonical = readFileSync(SELF_EXPRESSIVE_SOURCE, 'utf8');
const doctrine = readSelfExpressiveDoctrine(canonical);
const PATH = /^src\//;

describe('readSelfExpressiveDoctrine', () => {
	it('reads both credos, the five facets and the gates from the canonical page', () => {
		expect(doctrine.credo).toMatch(/^Code expresses behavior\. .*Documentation explains the why\.$/);
		expect(doctrine.gardenCredo).toMatch(/^Human intention guides growth\. .*preserves integrity\.$/);
		expect(doctrine.facets.map((row) => row.facet)).toEqual([
			'Self-expressive code',
			'System-reflective architecture',
			'Self-expressive data model',
			'Comment-free by default',
			'One source of truth',
		]);
		expect(doctrine.gates.length).toBeGreaterThanOrEqual(5);
		expect(doctrine.checks.length).toBeGreaterThan(5);
		expect(doctrine.antiPatterns.length).toBeGreaterThan(5);
		expect(doctrine.cultivation.map((row) => row.stage)).toEqual([
			'Discover',
			'Extend',
			'Consolidate',
			'Prune',
			'Verify',
		]);
		expect(doctrine.knowledge.map((row) => row.kind)).toEqual([
			'Intention',
			'Declaration',
			'Implementation',
			'Evidence',
		]);
	});

	it('names only gates that exist', () => {
		const gates = [...doctrine.gates.map((row) => row.gate), ...doctrine.health.flatMap((row) => row.heldBy ?? [])];
		for (const gate of gates) expect(existsSync(gate), gate).toBe(true);
		expect(doctrine.health.some((row) => row.heldBy === null)).toBe(true);
	});

	it('follows one real fact down the structure: every path exists, every name is exported by the module', () => {
		const levels = Object.fromEntries(doctrine.levels.map((row) => [row.level, row.example]));
		expect(Object.keys(levels)).toEqual(['Repository', 'Domain', 'Module', 'Type', 'Function', 'Variable']);
		for (const path of doctrine.levels.map((row) => row.example).filter((example) => PATH.test(example)))
			expect(existsSync(path), path).toBe(true);
		const module = readFileSync(levels.Module, 'utf8');
		const barrel = readFileSync(levels.Domain, 'utf8');
		for (const name of [levels.Type, levels.Function, levels.Variable]) {
			expect(module, name).toMatch(new RegExp(`export (interface|type|function|const) ${name}\\b`));
			expect(barrel, name).toContain(name);
		}
	});

	it('draws only dependency edges the code has', () => {
		for (const edge of doctrine.edges) {
			expect(existsSync(edge.from), edge.from).toBe(true);
			expect(existsSync(edge.to), edge.to).toBe(true);
			// the import specifier of the target: `src/lib/server/retention/index.ts` is imported as `#lib/server/retention`
			const specifier = edge.to.replace(/^src\/lib\//, '#lib/').replace(/\/(index\.ts)?$/, '');
			expect(readFileSync(edge.from, 'utf8'), edge.from).toContain(`'${specifier}/`);
		}
	});

	it('throws when a section no longer reads, instead of drawing a page that disagrees with its source', () => {
		expect(() => readSelfExpressiveDoctrine(canonical.replace('## Cultivation', '## Gardening'))).toThrow(
			/Cultivation/,
		);
		expect(() =>
			readSelfExpressiveDoctrine(canonical.replace('| `src/lib/naming.gate.test.ts` |\n', '| somewhere |\n')),
		).toThrow(/review/);
	});
});
