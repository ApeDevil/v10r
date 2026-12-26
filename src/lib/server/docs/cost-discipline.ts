/**
 * The Cost-Efficient Design discipline as the `/cost-efficiency` page shows it: the credo, the cost model and
 * the seven questions grouped by the credo's four steps.
 *
 * Read from the canonical page, `docs/foundation/cost-efficient-design.md`, never written a second
 * time: the page is the method, and this only lifts its parts out so they can be laid out. A page
 * whose structure no longer reads (no credo, not seven questions, a step without questions) throws,
 * so a public page that disagrees with its source fails the build instead of shipping.
 */
import { BYTE_CLASSES, type ByteClass, type Transfer } from '#lib/ced/movement-census.ts';
import { getRawMarkdown } from './manifest';
import { markdownTable, plainText as plain, markdownSection as section } from './markdown-sections';

export const COST_DISCIPLINE_SOURCE = 'docs/foundation/cost-efficient-design.md';

/** One of the seven questions, in its place in the order. */
export interface CostQuestion {
	/** 1–7: an answer higher up removes the need for the ones below it. */
	position: number;
	/** The question's name: Elimination, Reuse, … */
	name: string;
	question: string;
	/** The canonical page's one or two sentences after the question. */
	answer: string;
}

/** A step of the credo (eliminate, minimize, bound, verify) and the questions it is made of. */
export interface CostStep {
	step: string;
	questions: CostQuestion[];
}

/** One growth class of cost complexity: how an operation's cost grows with demand. */
export interface CostGrowth {
	growth: string;
	meaning: string;
	example: string;
	/** The page calls this class a defect, not a cost. */
	defect: boolean;
}

/** One row of the canonical page's contract table: a cost claim declared next to the code, and its gate. */
export interface CostContract {
	declared: string;
	where: string;
	heldBy: string;
}

export interface CostDiscipline {
	credo: string;
	/** The cost of an operation, as the canonical page writes it. */
	model: string;
	/** The growth classes, from no run-time work to amplified on failure. */
	growth: CostGrowth[];
	steps: CostStep[];
	/** The resource-consumption contracts this repository declares, in the page's order. */
	contracts: CostContract[];
}

const QUESTION_COUNT = 7;

function credoOf(markdown: string): string {
	const quote = markdown
		.split('\n')
		.filter((line) => line.startsWith('>'))
		.map((line) => line.replace(/^>\s?/, ''))
		.join(' ');
	return plain(quote.match(/\*\*([^*]+)\*\*/)?.[1] ?? '');
}

function modelOf(markdown: string): string {
	return (
		section(markdown, 'The model')
			.match(/```\n([^`]+?)\n```/)?.[1]
			?.trim() ?? ''
	);
}

const COUNT_WORDS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5 };

/** The rows of the first table in `body` that starts with `header`, as plain cells. */
function tableRows(body: string, header: string): string[][] {
	return markdownTable(body, header).map((row) => row.map(plain));
}

/** The growth table under the model; the closing "The last N are defects" marks its last N rows. */
function growthOf(markdown: string): CostGrowth[] {
	const body = section(markdown, 'The model');
	const rows = tableRows(body, '| Growth |');
	const defects = COUNT_WORDS[body.match(/The last (\w+) are defects/)?.[1] ?? ''] ?? 0;
	return rows.map(([growth = '', meaning = '', example = ''], index) => ({
		growth,
		meaning,
		example,
		defect: index >= rows.length - defects,
	}));
}

function contractsOf(markdown: string): CostContract[] {
	return tableRows(
		section(markdown, 'A resource-consumption contract is a declaration with a gate'),
		'| What is declared |',
	).map(([declared = '', where = '', heldBy = '']) => ({ declared, where, heldBy }));
}

function questionsOf(markdown: string): CostQuestion[] {
	const items = section(markdown, 'The seven questions, in order')
		.split(/\n(?=\d+\. )/)
		.filter((item) => /^\d+\. /.test(item.trim()));
	return items.map((item) => {
		const match = item.trim().match(/^(\d+)\. \*\*([^.]+)\. ([^*]+)\*\*\s*([\s\S]*)$/);
		if (!match)
			throw new Error(`${COST_DISCIPLINE_SOURCE}: a question no longer reads as "N. **Name. Question?** answer"`);
		return { position: Number(match[1]), name: match[2], question: plain(match[3]), answer: plain(match[4]) };
	});
}

/** "eliminate (1), minimize (2–4: …), bound (5–6: …), verify (7)" → each step's first and last question. */
function stepRangesOf(markdown: string): { step: string; first: number; last: number }[] {
	const sentence = markdown.match(/read in four steps: ([^\n]+(?:\n[^\n]+)*?)\.\n/)?.[1] ?? '';
	return [...sentence.matchAll(/(\w+) \((\d)(?:–(\d))?/g)].map(([, step, first, last]) => ({
		step,
		first: Number(first),
		last: Number(last ?? first),
	}));
}

/** The discipline read from the canonical page's markdown. Throws when the page no longer reads. */
export function readCostDiscipline(markdown: string): CostDiscipline {
	const credo = credoOf(markdown);
	const model = modelOf(markdown);
	const questions = questionsOf(markdown);
	const growth = growthOf(markdown);
	const contracts = contractsOf(markdown);
	if (!credo) throw new Error(`${COST_DISCIPLINE_SOURCE}: the credo is missing`);
	if (!model) throw new Error(`${COST_DISCIPLINE_SOURCE}: the cost model is missing`);
	if (growth.length === 0 || growth.some((row) => !row.growth || !row.meaning) || !growth.some((row) => row.defect))
		throw new Error(`${COST_DISCIPLINE_SOURCE}: the growth classes no longer read`);
	if (contracts.length === 0 || contracts.some((row) => !row.declared || !row.where || !row.heldBy))
		throw new Error(`${COST_DISCIPLINE_SOURCE}: the resource-consumption contracts no longer read`);
	if (questions.length !== QUESTION_COUNT || questions.some((question, index) => question.position !== index + 1))
		throw new Error(`${COST_DISCIPLINE_SOURCE}: expected the questions 1–${QUESTION_COUNT} in order`);

	const steps = stepRangesOf(markdown).map(({ step, first, last }) => ({
		step,
		questions: questions.filter((question) => question.position >= first && question.position <= last),
	}));
	const grouped = steps.flatMap((step) => step.questions.map((question) => question.position));
	if (steps.some((step) => step.questions.length === 0) || grouped.join() !== questions.map((q) => q.position).join())
		throw new Error(`${COST_DISCIPLINE_SOURCE}: the credo's steps no longer cover the seven questions once, in order`);

	return { credo, model, growth, steps, contracts };
}

/** The discipline as the canonical page states it now. */
export function costDiscipline(): CostDiscipline {
	const markdown = getRawMarkdown(COST_DISCIPLINE_SOURCE);
	if (markdown === null) throw new Error(`${COST_DISCIPLINE_SOURCE} is not in the docs bundle`);
	return readCostDiscipline(markdown);
}

export const COST_SAFETY_SOURCE = 'docs/stack/ops/cost-safety.md';
export const COST_INVENTORY_SOURCE = 'docs/foundation/cost-exposure-inventory.md';
export const COST_ADOPTION_SOURCE = 'docs/foundation/cost-efficient-design-adoption.md';

/** One walk of the local crawl measurement: a full-site walk of the built deployment, before or after a change. */
export interface MeasuredWalk {
	/** Which rules the walker honoured, as the canonical page names it. */
	walk: string;
	/** before, after, … as the canonical page names it. */
	phase: string;
	runs: number;
	cpuSeconds: number;
	megabytes: number;
}

/** One charge period of the December 2026 incident, as billed and recorded in the cost-safety page. */
export interface IncidentPeriod {
	period: string;
	invocations: number;
	cpuHours: number;
	transferGb: number;
	billedUsd: number;
}

export type FindingState = 'fixed' | 'accepted' | 'open';

/** One finding of the cost-exposure audit of this repository. */
export interface InventoryFinding {
	number: number;
	finding: string;
	/** critical, high, medium, low, or accepted, as the inventory grades it. */
	severity: string;
	state: FindingState;
}

/**
 * One case reported back by a project that adopted the discipline, as the adoption guide records it:
 * anonymized unless the project is public (then `href` links its source), with how far the evidence
 * reaches. Words, not figures: a private project's figures stay with it.
 */
export interface AdoptionCase {
	case: string;
	href: string | null;
	lesson: string;
	measured: string;
	scope: string;
}

/** What has been measured, observed and found, each from the document that records it. */
export interface CostEvidence {
	measured: MeasuredWalk[];
	incident: IncidentPeriod[];
	findings: InventoryFinding[];
	adoption: AdoptionCase[];
}

/** "5,688" → 5688, "1.79 M" → 1790000, "$15.53" → 15.53, "199.5 s" → 199.5; NaN when it is not a figure. */
function figure(cell: string): number {
	const value = Number.parseFloat(cell.replace(/[$,]/g, ''));
	return / M$/.test(cell) ? value * 1e6 : value;
}

function figures<T>(source: string, rows: T[], numbers: (row: T) => number[]): T[] {
	if (rows.length === 0 || rows.some((row) => numbers(row).some((value) => !Number.isFinite(value))))
		throw new Error(`${source}: a table of figures no longer reads`);
	return rows;
}

/** The local crawl measurement of the canonical page; a walk's name is carried down its empty cells. */
export function readMeasuredWalks(markdown: string): MeasuredWalk[] {
	let walk = '';
	const rows = tableRows(section(markdown, 'What this repository measured (December 2026)'), '| Walk |').map(
		([name = '', phase = '', runs = '', cpu = '', bytes = '']) => {
			walk = name || walk;
			return { walk, phase, runs: figure(runs), cpuSeconds: figure(cpu), megabytes: figure(bytes) };
		},
	);
	return figures(COST_DISCIPLINE_SOURCE, rows, (row) => [row.runs, row.cpuSeconds, row.megabytes]);
}

/** The charge periods of the incident, from the cost-safety page. */
export function readIncident(markdown: string): IncidentPeriod[] {
	const rows = tableRows(section(markdown, 'What happened (December 2026)'), '| Charge period').map(
		([period = '', invocations = '', cpu = '', transfer = '', billed = '']) => ({
			period,
			invocations: figure(invocations),
			cpuHours: figure(cpu),
			transferGb: figure(transfer),
			billedUsd: figure(billed),
		}),
	);
	return figures(COST_SAFETY_SOURCE, rows, (row) => [row.invocations, row.cpuHours, row.transferGb, row.billedUsd]);
}

/** The inventory's findings: the grade is the exposure cell's first word, the state its status cell's. */
export function readFindings(markdown: string): InventoryFinding[] {
	return tableRows(section(markdown, 'Findings'), '| # |').map(
		([number = '', finding = '', exposure = '', status = '']) => {
			const severity = exposure.split(':')[0].trim().toLowerCase();
			const state: FindingState | null =
				severity === 'accepted' ? 'accepted' : /^Fixed/.test(status) ? 'fixed' : /^Open/.test(status) ? 'open' : null;
			if (!state || !Number.isInteger(Number(number)))
				throw new Error(`${COST_INVENTORY_SOURCE}: finding "${number}" no longer reads as fixed, accepted or open`);
			return { number: Number(number), finding, severity, state };
		},
	);
}

/** The adopting projects' cases; a case's link is kept only when it is a public https address. */
export function readAdoptionCases(markdown: string): AdoptionCase[] {
	const rows = markdownTable(section(markdown, 'Evidence from adopting projects'), '| Case |').map(
		([name = '', lesson = '', measured = '', scope = '']) => ({
			case: plain(name.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')),
			href: name.match(/\]\((https:\/\/[^)\s]+)\)/)?.[1] ?? null,
			lesson: plain(lesson),
			measured: plain(measured),
			scope: plain(scope),
		}),
	);
	if (rows.length === 0 || rows.some((row) => !row.case || !row.lesson || !row.measured || !row.scope))
		throw new Error(`${COST_ADOPTION_SOURCE}: the adopting projects' cases no longer read`);
	return rows;
}

function markdownOf(source: string): string {
	const markdown = getRawMarkdown(source);
	if (markdown === null) throw new Error(`${source} is not in the docs bundle`);
	return markdown;
}

/** The evidence as the four documents record it now. */
export function costEvidence(): CostEvidence {
	return {
		measured: readMeasuredWalks(markdownOf(COST_DISCIPLINE_SOURCE)),
		incident: readIncident(markdownOf(COST_SAFETY_SOURCE)),
		findings: readFindings(markdownOf(COST_INVENTORY_SOURCE)),
		adoption: readAdoptionCases(markdownOf(COST_ADOPTION_SOURCE)),
	};
}

/** One row of the canonical page's comparison of the two lenses: a question asked of each. */
export interface DataLensRow {
	aspect: string;
	movement: string;
	computation: string;
}

/** One row of the shared trade-offs between moving and computing. */
export interface DataTradeoff {
	tradeoff: string;
	movesLess: string;
	computesMore: string;
	pays: string;
}

/** Data movement and data computation as the canonical page states them, with its measured page view. */
export interface DataLenses {
	lenses: DataLensRow[];
	census: Transfer[];
	tradeoffs: DataTradeoff[];
}

const DATA_LENSES_SECTION = 'Data movement and data computation';

/** "622.7" → 622.7; "unknown" → null; anything else stops the read. */
function kilobytes(cell: string): number | null {
	if (cell === 'unknown') return null;
	const value = Number(cell.replace(/,/g, ''));
	if (!Number.isFinite(value)) throw new Error(`${COST_DISCIPLINE_SOURCE}: "${cell}" is not a size in KB`);
	return value;
}

/** The two lenses, the measured page view and the trade-offs. Throws when the section no longer reads. */
export function readDataLenses(markdown: string): DataLenses {
	const body = section(markdown, DATA_LENSES_SECTION);
	const lenses = tableRows(body, '| Lens |').map(([aspect = '', movement = '', computation = '']) => ({
		aspect,
		movement,
		computation,
	}));
	const census = tableRows(body, '| Transfer |').map(
		([name = '', byteClass = '', neededBy = '', requests = '', decoded = '', encoded = '']): Transfer => {
			if (!(BYTE_CLASSES as readonly string[]).includes(byteClass))
				throw new Error(`${COST_DISCIPLINE_SOURCE}: "${byteClass}" is not a class of bytes`);
			const decodedKb = kilobytes(decoded);
			if (decodedKb === null) throw new Error(`${COST_DISCIPLINE_SOURCE}: ${name} has no decoded size`);
			return {
				name,
				byteClass: byteClass as ByteClass,
				neededBy: neededBy === 'the view' ? 'view' : neededBy,
				requests: Number(requests),
				decodedKb,
				encodedKb: kilobytes(encoded),
			};
		},
	);
	const tradeoffs = tableRows(body, '| Trade-off |').map(
		([tradeoff = '', movesLess = '', computesMore = '', pays = '']) => ({ tradeoff, movesLess, computesMore, pays }),
	);
	if (
		lenses.length === 0 ||
		lenses.some((row) => !row.movement || !row.computation) ||
		census.length === 0 ||
		census.some((row) => !Number.isInteger(row.requests)) ||
		tradeoffs.length === 0 ||
		tradeoffs.some((row) => !row.pays)
	)
		throw new Error(`${COST_DISCIPLINE_SOURCE}: "${DATA_LENSES_SECTION}" no longer reads`);
	return { lenses, census, tradeoffs };
}

/** The two lenses as the canonical page states them now. */
export function dataLenses(): DataLenses {
	return readDataLenses(markdownOf(COST_DISCIPLINE_SOURCE));
}

export const ENTITLEMENT_SOURCE = 'docs/blueprint/abuse/resource-entitlement.md';

export const ALLOCATION_VERDICTS = ['open', 'bounded', 'refused'] as const;
export type AllocationVerdict = (typeof ALLOCATION_VERDICTS)[number];

export const FIGURE_KINDS = ['measured', 'estimated', 'unknown'] as const;
export type FigureKind = (typeof FIGURE_KINDS)[number];

export const CHANGE_STATUSES = ['proposed', 'implemented', 'tested', 'deployed'] as const;
export type ChangeStatus = (typeof CHANGE_STATUSES)[number];

/** One row of the canonical page's comparison of resource entitlement and data meaning. */
export interface AllocationLensRow {
	aspect: string;
	entitlement: string;
	meaning: string;
}

/** Identity, entitlement, consent or cost: what answers it, and what never does. */
export interface SeparateQuestion {
	question: string;
	answeredBy: string;
	neverBy: string;
}

export interface AllocationCell {
	verdict: AllocationVerdict;
	bound: string;
}

export interface AllocationRow {
	operation: string;
	describe: string;
	cells: AllocationCell[];
}

/** One change of program #163, with how far it has come and what kind of figure backs it. */
export interface ProgramChange {
	change: string;
	before: string;
	after: string;
	figure: FigureKind;
	status: ChangeStatus | null;
}

export interface AllocationTradeoff {
	choice: string;
	saves: string;
	loses: string;
	heldBy: string;
}

/** Resource entitlement and data meaning as the canonical page and the allocation document state them. */
export interface AllocationLenses {
	lenses: AllocationLensRow[];
	questions: SeparateQuestion[];
	classes: string[];
	allocation: AllocationRow[];
	changes: ProgramChange[];
	tradeoffs: AllocationTradeoff[];
}

const ALLOCATION_SECTION = 'Resource entitlement and data meaning';
const ALLOCATION_HEADER = '| Operation (census row) |';

function verdictOf(cell: string): AllocationVerdict {
	const lower = cell.toLowerCase();
	if (lower.startsWith('open')) return 'open';
	if (lower.startsWith('refused')) return 'refused';
	return 'bounded';
}

function oneOf<T extends string>(cell: string, values: readonly T[], source: string): T {
	if (!(values as readonly string[]).includes(cell)) throw new Error(`${source}: "${cell}" is not one of ${values}`);
	return cell as T;
}

/** The lens, the program's before and after and its trade-offs; the questions and the table from the allocation document. */
export function readAllocationLenses(canonical: string, entitlement: string): AllocationLenses {
	const body = section(canonical, ALLOCATION_SECTION);
	const lenses = tableRows(body, '| Lens |').map(([aspect = '', entitlementCell = '', meaning = '']) => ({
		aspect,
		entitlement: entitlementCell,
		meaning,
	}));
	const changes = tableRows(body, '| Change |').map(
		([change = '', before = '', after = '', figure = '', status = '']) => ({
			change,
			before,
			after,
			figure: oneOf(figure, FIGURE_KINDS, COST_DISCIPLINE_SOURCE),
			status: status === '—' ? null : oneOf(status, CHANGE_STATUSES, COST_DISCIPLINE_SOURCE),
		}),
	);
	const tradeoffs = tableRows(body, '| Choice |').map(([choice = '', saves = '', loses = '', heldBy = '']) => ({
		choice,
		saves,
		loses,
		heldBy,
	}));
	const questions = tableRows(section(entitlement, 'Four separate questions'), '| Question |').map(
		([question = '', answeredBy = '', neverBy = '']) => ({ question, answeredBy, neverBy }),
	);
	const allocationBody = section(entitlement, 'The allocation');
	const header = allocationBody.split('\n').find((line) => line.startsWith(ALLOCATION_HEADER)) ?? '';
	const classes = header.slice(1, -1).split('|').slice(1).map(plain);
	const allocation = tableRows(allocationBody, ALLOCATION_HEADER).map(([operationCell = '', ...cells]) => {
		const [operation = '', describe = ''] = operationCell.split(/:\s(.*)/s);
		return { operation, describe, cells: cells.map((bound) => ({ verdict: verdictOf(bound), bound })) };
	});
	if (
		lenses.length === 0 ||
		lenses.some((row) => !row.entitlement || !row.meaning) ||
		changes.length === 0 ||
		changes.some((row) => !row.before || !row.after) ||
		tradeoffs.length === 0 ||
		tradeoffs.some((row) => !row.heldBy)
	)
		throw new Error(`${COST_DISCIPLINE_SOURCE}: "${ALLOCATION_SECTION}" no longer reads`);
	if (
		questions.length !== 4 ||
		classes.length === 0 ||
		allocation.length === 0 ||
		allocation.some((row) => !row.describe || row.cells.length !== classes.length)
	)
		throw new Error(`${ENTITLEMENT_SOURCE}: the questions or the allocation no longer read`);
	return { lenses, questions, classes, allocation, changes, tradeoffs };
}

/** Resource entitlement and data meaning as the two documents state them now. */
export function allocationLenses(): AllocationLenses {
	return readAllocationLenses(markdownOf(COST_DISCIPLINE_SOURCE), markdownOf(ENTITLEMENT_SOURCE));
}
