/**
 * GRAPH VOCABULARY GATE (R-4, R-6, R-9).
 *
 * `graph/schema.ts` is the one declaration of what Neo4j holds. This gate fails when Cypher in
 * the codebase names a label or relationship type the schema does not declare (or one it
 * retired), when a declared retrieval relationship has no reader, when setup stops deriving
 * from the schema, or when the docs' vocabulary table drifts from it.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GRAPH_LABELS, GRAPH_RELATIONSHIPS, GRAPH_SCHEMA_STATEMENTS, RETIRED_GRAPH_NAMES } from './schema';

const ROOT = join(import.meta.dirname, '../../../..');

function sources(dir: string): string[] {
	const out: string[] = [];
	for (const name of readdirSync(dir)) {
		const abs = join(dir, name);
		if (statSync(abs).isDirectory()) {
			if (name !== 'node_modules' && name !== 'paraglide') out.push(...sources(abs));
		} else if (/\.(ts|svelte)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(abs);
	}
	return out;
}

/** Files that hold Cypher: a statement keyword followed by a pattern. */
const CYPHER = /\b(MATCH|MERGE|CREATE)\s*\(/;
const cypherFiles = [...sources(join(ROOT, 'src')), ...sources(join(ROOT, 'scripts'))]
	.filter((f) => !f.endsWith('graph/schema.ts'))
	.map((f) => ({ file: f.slice(ROOT.length + 1), text: readFileSync(f, 'utf8') }))
	.filter(({ text }) => CYPHER.test(text));

/** Labels in node patterns `(n:Label` / `(:Label`, relationship types in `[r:TYPE` / `[:TYPE`. */
function namesIn(text: string): { labels: Set<string>; relationships: Set<string> } {
	const labels = new Set<string>();
	const relationships = new Set<string>();
	for (const m of text.matchAll(/\(\w*:([A-Z][A-Za-z]+)[\s{)]/g)) labels.add(m[1]);
	for (const m of text.matchAll(/\[\w*:([A-Z][A-Z_]+)[\s{*\]]/g)) relationships.add(m[1]);
	return { labels, relationships };
}

const declaredLabels = new Set<string>(GRAPH_LABELS.map((l) => l.label));
const declaredRelationships = new Set<string>(GRAPH_RELATIONSHIPS.map((r) => r.type));

describe('graph vocabulary gate', () => {
	it('finds the Cypher it checks', () => {
		expect(cypherFiles.length).toBeGreaterThan(5);
	});

	it('every label and relationship type Cypher names is declared', () => {
		const problems: string[] = [];
		for (const { file, text } of cypherFiles) {
			const { labels, relationships } = namesIn(text);
			for (const l of labels) if (!declaredLabels.has(l)) problems.push(`${file}: label :${l}`);
			for (const r of relationships) if (!declaredRelationships.has(r)) problems.push(`${file}: relationship :${r}`);
		}
		expect(problems).toEqual([]);
	});

	it('no retired name is declared again', () => {
		for (const l of RETIRED_GRAPH_NAMES.labels) expect(declaredLabels.has(l)).toBe(false);
		for (const r of RETIRED_GRAPH_NAMES.relationships) expect(declaredRelationships.has(r)).toBe(false);
		const statements = Object.values(GRAPH_SCHEMA_STATEMENTS).flat().join('\n');
		for (const s of RETIRED_GRAPH_NAMES.schema) expect(statements).not.toMatch(new RegExp(`\\b${s}\\b`));
	});

	it('every retrieval relationship has a reader (none is write-only)', () => {
		const queries = readFileSync(join(ROOT, 'src/lib/server/graph/retrieval/queries.ts'), 'utf8');
		for (const r of GRAPH_RELATIONSHIPS.filter((x) => x.graph === 'retrieval')) {
			expect(queries, r.type).toMatch(new RegExp(`:${r.type}\\b`));
		}
	});

	it('setup derives its statements from the schema', () => {
		const setup = readFileSync(join(ROOT, 'scripts/db/setup-neo4j.ts'), 'utf8');
		expect(setup).toContain('GRAPH_SCHEMA_STATEMENTS.retrieval');
		expect(setup).not.toMatch(/CREATE (CONSTRAINT|INDEX|FULLTEXT)/);
		const demo = readFileSync(join(ROOT, 'src/lib/server/showcases/graph/constraints.ts'), 'utf8');
		expect(demo).toContain('GRAPH_SCHEMA_STATEMENTS.demo');
	});

	it("the docs' vocabulary table lists exactly the declared names", () => {
		const doc = readFileSync(join(ROOT, 'docs/stack/data/neo4j.md'), 'utf8');
		const section = doc.slice(doc.indexOf('## Vocabulary'), doc.indexOf('\n## ', doc.indexOf('## Vocabulary') + 1));
		const rows = [...section.matchAll(/^\| `:?([A-Za-z_]+)` \| (label|relationship) \| (retrieval|demo) \|/gm)].map(
			(m) => `${m[2]}:${m[1]}:${m[3]}`,
		);
		const expected = [
			...GRAPH_LABELS.map((l) => `label:${l.label}:${l.graph}`),
			...GRAPH_RELATIONSHIPS.map((r) => `relationship:${r.type}:${r.graph}`),
		];
		expect(rows.sort()).toEqual(expected.sort());
	});
});
