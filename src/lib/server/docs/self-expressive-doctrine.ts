/**
 * The Self-Expressive Project doctrine as the `/code-garden` page shows it: the credos, the five
 * facets, the gates, the structure from repository to variable, where knowledge lives, cultivation
 * and health.
 *
 * Read from the canonical page, `docs/foundation/self-expressive-project.md`, never written a second
 * time. A page whose structure no longer reads (a missing credo, an empty table, a cell left blank)
 * throws, so the public page fails the build instead of disagreeing with its source.
 */
import { getRawMarkdown } from './manifest';
import { markdownSection, markdownTable, plainText } from './markdown-sections';

export const SELF_EXPRESSIVE_SOURCE = 'docs/foundation/self-expressive-project.md';

export interface DoctrineFacet {
	facet: string;
	meaning: string;
	enforcedBy: string;
}

export interface DoctrineGate {
	gate: string;
	failsWhen: string;
}

/** One row of "Applying it to a change": what is being added, the question to ask, who owns the answer. */
export interface DoctrineCheck {
	adding: string;
	ask: string;
	owner: string;
}

export interface DoctrineAntiPattern {
	antiPattern: string;
	why: string;
	instead: string;
}

export interface StructureLevel {
	level: string;
	tells: string;
	example: string;
}

export interface StructureEdge {
	from: string;
	to: string;
	why: string;
}

export interface KnowledgeKind {
	kind: string;
	carries: string;
	livesIn: string;
	exception: string;
}

export interface CultivationStage {
	stage: string;
	does: string;
	doneWhen: string;
}

export interface HealthSignal {
	signal: string;
	lookAt: string;
	/** The gate that holds the signal; null when the page says it is a review question. */
	heldBy: string | null;
}

export interface SelfExpressiveDoctrine {
	/** "Code expresses behavior. …" */
	credo: string;
	/** "Human intention guides growth. …" */
	gardenCredo: string;
	/** The prose of each section that has some, in the page's words. */
	prose: { garden: string[]; structure: string[]; knowledge: string[]; cultivation: string[]; health: string[] };
	facets: DoctrineFacet[];
	gates: DoctrineGate[];
	checks: DoctrineCheck[];
	antiPatterns: DoctrineAntiPattern[];
	levels: StructureLevel[];
	edges: StructureEdge[];
	knowledge: KnowledgeKind[];
	cultivation: CultivationStage[];
	health: HealthSignal[];
}

const SECTIONS = {
	facets: 'Five facets',
	gates: 'Executable form',
	checks: 'Applying it to a change',
	antiPatterns: 'Anti-patterns',
	garden: 'The Code Garden',
	structure: 'Structure: a tree to read, a graph to depend on',
	knowledge: 'Where knowledge lives',
	cultivation: 'Cultivation',
	health: 'Health',
} as const;

/** The bold sentence of the first blockquote in `text`. */
function quoteOf(text: string): string {
	const lines = text.split('\n');
	const first = lines.findIndex((line) => line.startsWith('>'));
	if (first < 0) return '';
	const end = lines.findIndex((line, index) => index > first && !line.startsWith('>'));
	const quote = lines
		.slice(first, end < 0 ? undefined : end)
		.map((line) => line.replace(/^>\s?/, ''))
		.join(' ');
	return plainText(quote.match(/\*\*([^*]+)\*\*/)?.[1] ?? '');
}

/** The section's paragraphs of prose: no tables, quotes, headings or rules. */
function proseOf(body: string): string[] {
	return body
		.split(/\n\s*\n/)
		.map((block) => block.trim())
		.filter((block) => block && !/^(\||>|#|---)/.test(block))
		.map(plainText);
}

/** The rows of a section's table, every one with `width` filled cells; throws otherwise. */
function rows(markdown: string, heading: string, header: string, width: number): string[][] {
	const table = markdownTable(markdownSection(markdown, heading), header);
	if (table.length === 0 || table.some((row) => row.length < width || row.slice(0, width).some((cell) => !cell)))
		throw new Error(`${SELF_EXPRESSIVE_SOURCE}: the table under "${heading}" no longer reads`);
	return table;
}

/** The inline code a cell consists of, or null when it is prose. */
function codeOf(cell: string): string | null {
	return cell.match(/^`([^`]+)`$/)?.[1] ?? null;
}

/** The doctrine read from the canonical page's markdown. Throws when the page no longer reads. */
export function readSelfExpressiveDoctrine(markdown: string): SelfExpressiveDoctrine {
	const plain = (row: string[]) => row.map(plainText);
	const credo = quoteOf(markdown.slice(0, markdown.indexOf('\n## ')));
	const gardenBody = markdownSection(markdown, SECTIONS.garden);
	const gardenCredo = quoteOf(gardenBody);
	if (!credo) throw new Error(`${SELF_EXPRESSIVE_SOURCE}: the credo is missing`);
	if (!gardenCredo) throw new Error(`${SELF_EXPRESSIVE_SOURCE}: the Code Garden credo is missing`);

	const healthRows = rows(markdown, SECTIONS.health, '| Signal |', 3);
	const health = healthRows.map(([signal, lookAt, heldBy]) => {
		const gate = codeOf(heldBy);
		if (!gate && plainText(heldBy) !== 'review')
			throw new Error(`${SELF_EXPRESSIVE_SOURCE}: a health signal is held by a gate or by "review", not "${heldBy}"`);
		return { signal: plainText(signal), lookAt: plainText(lookAt), heldBy: gate };
	});

	const doctrine: SelfExpressiveDoctrine = {
		credo,
		gardenCredo,
		prose: {
			garden: proseOf(gardenBody),
			structure: proseOf(markdownSection(markdown, SECTIONS.structure)),
			knowledge: proseOf(markdownSection(markdown, SECTIONS.knowledge)),
			cultivation: proseOf(markdownSection(markdown, SECTIONS.cultivation)),
			health: proseOf(markdownSection(markdown, SECTIONS.health)),
		},
		facets: rows(markdown, SECTIONS.facets, '| Facet |', 3)
			.map(plain)
			.map(([facet, meaning, enforcedBy]) => ({ facet, meaning, enforcedBy })),
		gates: rows(markdown, SECTIONS.gates, '| Gate |', 2)
			.map(plain)
			.map(([gate, failsWhen]) => ({ gate, failsWhen })),
		checks: rows(markdown, SECTIONS.checks, '| You are adding', 3)
			.map(plain)
			.map(([adding, ask, owner]) => ({ adding, ask, owner })),
		antiPatterns: rows(markdown, SECTIONS.antiPatterns, '| Anti-pattern |', 3)
			.map(plain)
			.map(([antiPattern, why, instead]) => ({ antiPattern, why, instead })),
		levels: rows(markdown, SECTIONS.structure, '| Level |', 3)
			.map(plain)
			.map(([level, tells, example]) => ({ level, tells, example })),
		edges: rows(markdown, SECTIONS.structure, '| From |', 3)
			.map(plain)
			.map(([from, to, why]) => ({ from, to, why })),
		knowledge: rows(markdown, SECTIONS.knowledge, '| Kind |', 4)
			.map(plain)
			.map(([kind, carries, livesIn, exception]) => ({ kind, carries, livesIn, exception })),
		cultivation: rows(markdown, SECTIONS.cultivation, '| Stage |', 3)
			.map(plain)
			.map(([stage, does, doneWhen]) => ({ stage, does, doneWhen })),
		health,
	};
	for (const [name, paragraphs] of Object.entries(doctrine.prose))
		if (paragraphs.length === 0) throw new Error(`${SELF_EXPRESSIVE_SOURCE}: the ${name} section has no prose`);
	return doctrine;
}

/** The doctrine as the canonical page states it now. */
export function selfExpressiveDoctrine(): SelfExpressiveDoctrine {
	const markdown = getRawMarkdown(SELF_EXPRESSIVE_SOURCE);
	if (markdown === null) throw new Error(`${SELF_EXPRESSIVE_SOURCE} is not in the docs bundle`);
	return readSelfExpressiveDoctrine(markdown);
}
