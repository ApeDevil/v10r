/**
 * Architecture fit: every reference architecture under one demand mix, read down to what a choice
 * between them needs. A projection of `evaluateAcrossArchitectures` and nothing else, so the
 * Studio's "Fit at scale", `explore_architecture` with `demand` and the /scalability page give the
 * same answer. Model words are English; a view localizes its own labels.
 *
 * Doctrine: `docs/foundation/scale-appropriate-architecture.md`.
 */
import type { PriceList } from '#lib/ced/workload-cost.ts';
import {
	type CapacityEvidenceKind,
	operationalComplexity,
	type ReferenceArchitectureId,
	referenceArchitecture,
} from '#patterns/architecture-engineering/index.ts';
import type { DemandMix, DemandProblem, WorkloadClass } from './demand-mix.ts';
import { evaluateAcrossArchitectures } from './scale-comparison.ts';
import type { CapacityResource, CapacityResourceId, EvaluatedCriterion, Quantity } from './scale-evaluation.ts';

export interface ArchitectureFit {
	architecture: ReferenceArchitectureId;
	title: string;
	current: boolean;
	/** Offered classes this architecture cannot serve at all. */
	unsupported: WorkloadClass[];
	/** Served ÷ offered units over every class; refused and unsupported demand count as not served. */
	servedShare: Quantity;
	bottleneck: {
		resource: CapacityResourceId;
		label: string;
		headroomFactor: Quantity;
		binding: boolean;
		consequence: CapacityResource['consequence'];
		/** Labels of every resource whose band overlaps the bottleneck's, the bottleneck first. */
		candidates: string[];
	} | null;
	/** List price before any allowance or credit; a `partial` total is a floor. */
	month: { total: number | null; coverage: 'complete' | 'partial'; counted: { unit: string; amount: number }[] };
	standingUnits: number;
	/** Leaving transition criteria the mix can be placed against, expanding and simplifying alike. */
	criteria: EvaluatedCriterion[];
	/** Resources the model meets that no source gives a limit for. */
	unknownLimits: string[];
	kind: CapacityEvidenceKind;
}

export type ArchitectureFitResult = { ok: true; fits: ArchitectureFit[] } | { ok: false; problems: DemandProblem[] };

export function architectureFits(mix: DemandMix, prices: PriceList): ArchitectureFitResult {
	const fits: ArchitectureFit[] = [];
	for (const { architecture, result } of evaluateAcrossArchitectures(mix, prices)) {
		if (!result.ok) return { ok: false, problems: result.problems };
		const { evaluation } = result;
		const profile = referenceArchitecture(architecture);
		const resourceOf = (id: CapacityResourceId) => evaluation.capacity.resources.find((resource) => resource.id === id);
		const label = (id: CapacityResourceId) => resourceOf(id)?.label ?? id;
		const outcomes = evaluation.resilience.outcomes;
		const offered = outcomes.reduce((sum, outcome) => sum + outcome.offered, 0);
		const served = (band: 'value' | 'low' | 'high') =>
			offered === 0 ? 1 : outcomes.reduce((sum, outcome) => sum + outcome.served[band], 0) / offered;
		const bottleneck = evaluation.capacity.bottleneck;
		const { month } = evaluation.economics;
		fits.push({
			architecture,
			title: profile.title,
			current: evaluation.current,
			unsupported: evaluation.demand.unsupported,
			servedShare: {
				value: served('value'),
				unit: 'share of offered demand',
				kind: evaluation.economics.kind,
				low: served('low'),
				high: served('high'),
			},
			bottleneck: bottleneck && {
				resource: bottleneck.resource,
				label: label(bottleneck.resource),
				headroomFactor: bottleneck.headroomFactor,
				binding: bottleneck.binding,
				consequence: resourceOf(bottleneck.resource)?.consequence ?? null,
				candidates: bottleneck.candidates.map(label),
			},
			month: {
				total: month.total,
				coverage: month.coverage,
				counted: month.counted.map((line) => ({ unit: line.unit, amount: line.amount })),
			},
			standingUnits: operationalComplexity(profile).standingUnits,
			criteria: evaluation.evolution.criteria.filter((criterion) => criterion.position !== null),
			unknownLimits: evaluation.capacity.resources
				.filter((resource) => resource.limit === null)
				.map((resource) => resource.label),
			kind: evaluation.economics.kind,
		});
	}
	return { ok: true, fits };
}
