/**
 * Cross-surface consistency gate (POE Slice 6): every human and agent surface that shows the
 * pattern library reads the same registry, graph and verification projection, so they must agree
 * on identities, counts, relationships, needs, maturity and health. A surface that drifted
 * (a second ontology, a stale generated page, a hand map) fails here by name.
 *
 * Surfaces: the registry; the catalog (`/docs/pattern-library`); the human explorer
 * (`/docs/pattern-library/explorer`) and the MCP App explorer (`explore_patterns`, which both read
 * `pattern-explorer.ts`); the generated pattern pages and agent-skill references (committed
 * markdown); the MCP query tools (`get_pattern`); Vely (`search_pattern_library` rows); and the
 * showcase projection (`patternsShownAt`, the "Patterns shown here" links).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { patternLibraryRow } from '#lib/server/ai/tools/search-pattern-library.ts';
import { healthSummary, maturityText } from '#patterns/evidence/evidence-text.ts';
import { EXPLORER_PERSPECTIVES } from '#patterns/explorer-perspectives.ts';
import { needsSummary } from '#patterns/infrastructure-needs.ts';
import { explorePatterns } from '#patterns/pattern-explorer.ts';
import { graphOf } from '#patterns/pattern-graph.ts';
import { getPattern } from '#patterns/query.ts';
import { maturityOf, verificationOf } from '#patterns/schema.ts';
import { buildCatalog } from './catalog';
import { explorerView } from './explorer-view';
import { REGISTRY } from './registry';
import { patternsShownAt, showcasePage, showcasePages } from './shown-at';

const ROOT = resolve(import.meta.dirname, '../../../..');
const ids = REGISTRY.patterns.map((pattern) => pattern.id);
const graph = graphOf(REGISTRY);
const SKILLS = resolve(ROOT, 'skills');
const skillReferences = (id: string) =>
	readdirSync(SKILLS, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => resolve(SKILLS, entry.name, 'references', `${id}.md`))
		.filter((path) => existsSync(path))
		.map((path) => readFileSync(path, 'utf8'));
const page = (id: string) => readFileSync(resolve(ROOT, 'docs/pattern-library', `${id}.md`), 'utf8');

describe('every surface names the same records', () => {
	it('the projection is attached (otherwise every surface would read "unassessed")', () => {
		expect(REGISTRY.verificationRefused ?? []).toEqual([]);
	});

	it('catalog, explorer catalog and explorer finder list the registry, once each, in order', () => {
		const catalog = buildCatalog().groups.flatMap((group) =>
			group.categories.flatMap((c) => c.patterns.map((p) => p.id)),
		);
		const overview = explorePatterns(REGISTRY, {}, { catalog: true });
		if (!overview.ok || overview.exploration.kind !== 'overview') throw new Error('no overview');
		expect(new Set(catalog)).toEqual(new Set(ids));
		expect(catalog).toHaveLength(ids.length);
		expect(overview.exploration.catalog?.map((entry) => entry.id)).toEqual(ids);
		const finder = explorerView(new URLSearchParams('all=1'));
		expect(finder.total).toBe(ids.length);
		expect(finder.results.map((entry) => entry.id)).toEqual(ids);
		expect(buildCatalog().counts.total).toBe(ids.length);
	});

	it('the overview counts connected and unconnected records from the same graph', () => {
		const overview = explorePatterns(REGISTRY, {});
		if (!overview.ok || overview.exploration.kind !== 'overview') throw new Error('no overview');
		const connected = ids.filter(
			(id) =>
				graph.edgesFrom(id).some((edge) => edge.type !== 'references') ||
				graph.edgesTo(id).some((edge) => edge.type !== 'references'),
		);
		expect(overview.exploration.patterns.length + overview.exploration.unconnected).toBe(ids.length);
		expect(overview.exploration.patterns.map((entry) => entry.id).sort()).toEqual(connected.sort());
	});
});

describe.each(ids)('%s reads the same on every surface', (id) => {
	const record = REGISTRY.patterns.find((pattern) => pattern.id === id);
	if (!record) throw new Error(id);
	const derived = maturityOf(REGISTRY, id);
	const label = maturityText(REGISTRY, id);
	const health = healthSummary(verificationOf(REGISTRY, id));
	const outcome = explorePatterns(REGISTRY, { id }, { perspectives: EXPLORER_PERSPECTIVES });
	if (!outcome.ok || outcome.exploration.kind !== 'focus') throw new Error(`no focus for ${id}`);
	const focus = outcome.exploration.focus;

	it('maturity and health', () => {
		const entry = buildCatalog()
			.groups.flatMap((group) => group.categories.flatMap((c) => c.patterns))
			.find((p) => p.id === id);
		expect(entry?.maturity).toBe(derived);
		expect(entry?.health).toBe(health);
		expect(entry?.maturityLabel).toBe(label);
		expect(focus.maturity).toBe(derived);
		expect(focus.health).toBe(health);
		expect(focus.perspectives.evidence?.maturity).toBe(derived);
		expect(focus.perspectives.evidence?.health).toBe(health);
		expect(patternLibraryRow(record).maturity).toBe(label);
		const card = getPattern(REGISTRY, { ids: [id] });
		expect(card.ok && card.text).toContain(`**Maturity (derived):** ${label}`);
		expect(page(id)).toContain(`**Maturity (derived):** ${label}`);
		for (const reference of skillReferences(id)) expect(reference).toContain(`**Maturity (derived):** ${label}`);
	});

	it('kind, category and needs', () => {
		const needs = needsSummary(graph.needs(id), { condition: true });
		expect(focus.kind).toBe(record.kind);
		expect(focus.perspectives.taxonomy?.kind).toBe(record.kind);
		expect(focus.perspectives.taxonomy?.category.id).toBe(record.category);
		expect(focus.needsSummary).toBe(needs);
		expect(patternLibraryRow(record).needs).toBe(needs);
		if (needs) expect(page(id)).toContain(`**Needs:** ${needs}`);
		expect(page(id)).toContain(`**Kind:** ${record.kind}`);
	});

	it('relationships and their inverses', () => {
		const composition = focus.perspectives.composition;
		const dependencies = focus.perspectives.dependencies;
		expect(composition?.partOf.map((entry) => entry.id).sort()).toEqual(
			graph
				.edgesTo(id, 'composes')
				.map((edge) => edge.from)
				.sort(),
		);
		expect(composition?.specializations.sort()).toEqual(
			graph
				.edgesTo(id, 'specializes')
				.map((edge) => edge.from)
				.sort(),
		);
		expect(dependencies?.referencedBy.sort()).toEqual([...focus.referencedBy].sort());
		expect(dependencies?.references).toEqual(record.references.map((entry) => entry.id));
		expect(dependencies?.foundations).toEqual(record.builds_on.map((entry) => entry.id));
		// A reference is context only: it never becomes a prerequisite or an adoption step.
		const steps = new Set(focus.perspectives.adoption?.steps.map((step) => step.id));
		for (const reference of record.references.map((entry) => entry.id)) {
			if (!focus.prerequisites.some((entry) => entry.id === reference)) expect(steps.has(reference)).toBe(false);
		}
		// Composition is a tree of distinct records.
		const nodes = composition?.constituents.map((node) => node.id) ?? [];
		expect(new Set(nodes).size).toBe(nodes.length);
		expect(nodes).not.toContain(id);
		expect(patternLibraryRow(record).builds_on).toEqual(record.builds_on.map((entry) => entry.id));
	});

	it('the generated pages and skill references link to the explorer', () => {
		const href = `/docs/pattern-library/explorer?id=${encodeURIComponent(id)}`;
		expect(page(id)).toContain(href);
		for (const reference of skillReferences(id)) expect(reference).toContain(href);
	});
});

describe('the showcase projection', () => {
	it('lists exactly the records whose showcase evidence cites the page', () => {
		const pages = showcasePages();
		expect(pages.length).toBeGreaterThan(0);
		for (const pathname of pages) {
			const shown = patternsShownAt(pathname).map((entry) => entry.id);
			const citing = REGISTRY.patterns
				.filter((pattern) =>
					pattern.evidence.some((entry) => entry.kind === 'showcase' && showcasePage(entry.path) === pathname),
				)
				.map((pattern) => pattern.id);
			expect(shown, pathname).toEqual(citing);
			for (const entry of patternsShownAt(pathname)) expect(entry.maturity).toBe(maturityOf(REGISTRY, entry.id));
		}
	});

	it('a page no record cites gets nothing, never a guess', () => {
		expect(patternsShownAt('/showcases/no-such-page')).toEqual([]);
	});
});
