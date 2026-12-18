/**
 * Workflow pages ↔ pattern records (D-25).
 *
 * A concrete workflow page (`#lib/workflows/catalog.ts`) is not a registry record: `kind: workflow`
 * records are the patterns of reusable procedures, and a record's own tutorial is one of its `docs`.
 * Which records a page APPLIES is declared here, once per page, in the registry's own relationship
 * meanings (`#patterns/schema.ts`), and nowhere else:
 * - `builds_on`  a foundation the procedure needs in place;
 * - `composes`   a record the procedure is made of, at a level (`required`, or `conditional` /
 *                `optional` with its `when`): following the page obliges that record's invariants;
 * - `references` context only; obliges nothing.
 * Both directions are derived from this declaration: the page's "patterns applied" list and each
 * record's "applied by" links (pattern pages, the Pattern Explorer). A reference that breaks a rule
 * is reported by `workflowReferenceProblems` (the consistency gate fails on it), never repaired.
 *
 * Server-side, not on the card: the catalog ships in every page's navigation bundle, and these
 * references are only read on the server.
 */
import { REGISTRY, type Registry } from '#lib/server/patterns/index.ts';
import { type WorkflowCard, workflowHref, workflows } from '#lib/workflows/catalog.ts';
import type { PageApplication } from '#patterns/explorer-perspectives.ts';
import { CONSTITUENT_LEVELS, type Constituent, maturityOf, type RelationshipRef } from '#patterns/schema.ts';

export interface WorkflowPatterns {
	builds_on: readonly RelationshipRef[];
	composes: readonly Constituent[];
	references: readonly RelationshipRef[];
}

const NONE: WorkflowPatterns = { builds_on: [], composes: [], references: [] };

/** Per catalog slug; every page has an entry (an empty one when it applies no record). */
export const WORKFLOW_PATTERNS: Readonly<Record<string, WorkflowPatterns>> = {
	'ai-project-folder': {
		...NONE,
		references: [
			{
				id: 'pim-sheet-transform',
				why: 'The same folder discipline the PIM job folders use (sources in input/, one dated output folder per run, instructions in a plain file, no git), done by hand without the pim program or its gates.',
			},
		],
	},
	'excel-with-ai': {
		...NONE,
		references: [
			{
				id: 'pim-sheet-transform',
				why: 'The automated, gated form of this job. The page applies the same split (a script touches the rows, the result is checked by numbers) without obliging its invariants: no typed recipe, no column walk, no target-schema check.',
			},
		],
	},
	'powerpoint-with-ai': NONE,
	'animated-explanations': NONE,
};

/** How a page relates to a record: the registry relationship it declares. */
export type WorkflowRelation = keyof WorkflowPatterns;

export interface WorkflowApplication {
	slug: string;
	href: string;
	id: string;
	relation: WorkflowRelation;
	level?: string;
	when?: string;
	why: string;
}

export interface AppliedPattern extends WorkflowApplication {
	title: string;
	kind: string;
	maturity: string;
}

type Declarations = Readonly<Record<string, WorkflowPatterns>>;

/** Every declared reference, in catalog order, then foundations, parts, context. */
export function workflowApplications(
	cards: readonly WorkflowCard[] = workflows,
	declared: Declarations = WORKFLOW_PATTERNS,
): WorkflowApplication[] {
	return cards.flatMap((card) => {
		const href = workflowHref(card);
		const own = declared[card.slug] ?? NONE;
		const base = { slug: card.slug, href };
		return [
			...own.builds_on.map((ref) => ({ ...base, id: ref.id, relation: 'builds_on' as const, why: ref.why })),
			...own.composes.map((ref) => ({
				...base,
				id: ref.id,
				relation: 'composes' as const,
				level: ref.level,
				...(ref.when ? { when: ref.when } : {}),
				why: ref.why,
			})),
			...own.references.map((ref) => ({ ...base, id: ref.id, relation: 'references' as const, why: ref.why })),
		];
	});
}

/** The records a workflow page applies, each with its derived maturity (a reference never verifies). */
export function patternsAppliedBy(slug: string, registry: Registry = REGISTRY): AppliedPattern[] {
	const byId = new Map(registry.patterns.map((record) => [record.id, record]));
	return workflowApplications()
		.filter((entry) => entry.slug === slug && byId.has(entry.id))
		.map((entry) => {
			const record = byId.get(entry.id);
			return {
				...entry,
				title: record?.title ?? entry.id,
				kind: record?.kind ?? '',
				maturity: maturityOf(registry, entry.id),
			};
		});
}

/** The reverse: the workflow pages that declare a reference to this record. Derived, never authored. */
export function workflowsApplying(id: string): WorkflowApplication[] {
	return workflowApplications().filter((entry) => entry.id === id);
}

/** The same, as the Pattern Explorer's `appliedBy` (`dependencies` perspective) lists it. */
export function pageApplications(id: string): PageApplication[] {
	return workflowsApplying(id).map(({ href, relation, level, when, why }) => ({
		page: href,
		relation,
		...(relation === 'composes' && level ? { level } : {}),
		...(when ? { when } : {}),
		why,
	}));
}

/**
 * What is wrong with the declarations, each naming the page, the record and the rule: a page without
 * a declaration or a declaration without a page, an unknown record, a principle as a target
 * (principles are applied through registry assumptions), a record declared twice on one page, a
 * missing why, or a composition level / `when` that breaks the registry's constituent rule.
 */
export function workflowReferenceProblems(
	registry: Registry,
	cards: readonly WorkflowCard[] = workflows,
	declared: Declarations = WORKFLOW_PATTERNS,
): string[] {
	const byId = new Map(registry.patterns.map((record) => [record.id, record]));
	const problems: string[] = [];
	const where = 'src/lib/server/workflows/pattern-references.ts';
	for (const slug of Object.keys(declared))
		if (!cards.some((card) => card.slug === slug))
			problems.push(`${where}: '${slug}' is not a workflow page in the catalog`);
	for (const card of cards) {
		const at = `${where} '${card.slug}'`;
		if (!declared[card.slug]) {
			problems.push(`${at}: no declaration — add one (empty when the page applies no record)`);
			continue;
		}
		const all = workflowApplications([card], declared);
		for (const entry of all) {
			const record = byId.get(entry.id);
			if (!record)
				problems.push(`${at}: ${entry.relation} '${entry.id}' is not a registry record — fix the id or remove it`);
			else if (record.kind === 'principle')
				problems.push(
					`${at}: '${entry.id}' is a principle; principles are applied through registry assumptions, never a relationship target`,
				);
			if (!entry.why.trim()) problems.push(`${at}: ${entry.relation} '${entry.id}' has no why`);
		}
		const ids = all.map((entry) => entry.id);
		for (const id of new Set(ids.filter((id, index) => ids.indexOf(id) !== index)))
			problems.push(`${at}: '${id}' is declared more than once — keep the one relationship that holds`);
		for (const part of declared[card.slug].composes) {
			if (!(CONSTITUENT_LEVELS as readonly string[]).includes(part.level))
				problems.push(
					`${at}: composes '${part.id}' level '${part.level}' is not one of ${CONSTITUENT_LEVELS.join(', ')}`,
				);
			if (part.level === 'required' && part.when)
				problems.push(`${at}: composes '${part.id}' is required, so it takes no when`);
			if (part.level !== 'required' && !part.when?.trim())
				problems.push(`${at}: composes '${part.id}' is ${part.level}, so it needs the when that governs it`);
		}
	}
	return problems;
}
