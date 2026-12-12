/**
 * Registry → visualization projections for the Pattern MCP showcase.
 *
 * Imported only by the route's +page.server.ts (and its test): the page receives the projected
 * data, never this module, so the registry and the schema stay out of the client bundle. The
 * adoption edges are the schema's own `adoptionTargets` (the relation `recommend_emulation_plan`
 * and the Pattern Explorer walk); nothing here re-derives the graph. Structural validity is
 * enforced upstream by `patterns:validate`.
 */

import type { DagData } from '#lib/components/viz/graph/index.ts';
import { adoptionTargets, type Registry } from '#patterns/schema.ts';

/** The records adopting `pattern` brings in: builds on, composes, specializes (never references). */
const adopted = (pattern: Registry['patterns'][number]): string[] => adoptionTargets(pattern).map((edge) => edge.id);

export interface RegistryStats {
	patternCount: number;
	deepCount: number;
	lightCount: number;
	categoryCount: number;
	edgeCount: number;
	invariantCount: number;
	/** Category breakdown in first-seen registry order. */
	categories: Array<{ name: string; count: number }>;
}

export function computeStats(reg: Registry): RegistryStats {
	const categories: Array<{ name: string; count: number }> = [];
	for (const pattern of reg.patterns) {
		const entry = categories.find((c) => c.name === pattern.category);
		if (entry) {
			entry.count += 1;
		} else {
			categories.push({ name: pattern.category, count: 1 });
		}
	}
	const deepCount = reg.patterns.filter((p) => p.tier === 'deep').length;
	return {
		patternCount: reg.patterns.length,
		deepCount,
		lightCount: reg.patterns.length - deepCount,
		categoryCount: categories.length,
		edgeCount: reg.patterns.reduce((sum, p) => sum + adopted(p).length, 0),
		invariantCount: reg.patterns.reduce((sum, p) => sum + p.invariants.length, 0),
		categories,
	};
}

/**
 * Faithful projection of the DEEP-tier subgraph. The DAG is about emulation
 * order — a deep-card concept — and the ~125 edge-less light index rows would
 * drown the graph in "not drawn" nodes, so only deep records (and edges whose
 * both endpoints are deep) are projected. A deep node with zero edges still
 * becomes a node (DagGraph won't draw it — the page's data table covers it;
 * don't fabricate edges). Edges are adoption relationships (builds on, composes, specializes); direction is adopted → adopter, i.e. the
 * topological build order recommend_emulation_plan uses.
 */
export function toDagData(reg: Registry): DagData {
	const deep = reg.patterns.filter((p) => p.tier === 'deep');
	const deepIds = new Set(deep.map((p) => p.id));
	return {
		nodes: deep.map((p) => ({ id: p.id, label: p.short_title ?? p.title, group: p.category })),
		edges: deep.flatMap((p) =>
			adopted(p)
				.filter((dep) => deepIds.has(dep))
				.map((dep) => ({ source: dep, target: p.id })),
		),
	};
}
