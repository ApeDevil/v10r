/**
 * Resource-adaptive operation as the canonical page states it (`docs/foundation/cost-efficient-design.md`,
 * "Resource-adaptive operation"): criticality, budgets in layers, what each dependency's failure
 * changes, what each safety and privacy claim rests on, the billed units per day and the work that
 * waits for intent. Three public pages each draw one part of it (`/cost-efficiency`, `/scalability`,
 * `/assurance`); none writes it a second time. A table that no longer reads throws, so a page that
 * disagrees with its source fails the build.
 */
import { CHANGE_STATUSES, type ChangeStatus, COST_DISCIPLINE_SOURCE } from './cost-discipline';
import { getRawMarkdown } from './manifest';
import { markdownTable, plainText as plain, markdownSection as section } from './markdown-sections';

const SECTION = 'Resource-adaptive operation';

export const ADAPTATION_KINDS = ['availability', 'security', 'privacy', 'financial'] as const;
export type AdaptationKind = (typeof ADAPTATION_KINDS)[number];

export const COUNT_SCOPES = ['per instance', 'shared', 'at the provider'] as const;
export type CountScope = (typeof COUNT_SCOPES)[number];

export const SAFEGUARD_STATUSES = [
	'proposed',
	'implemented',
	'tested',
	'deployed',
	'enabled',
	'verified',
	'unknown',
] as const;
export type SafeguardStatus = (typeof SAFEGUARD_STATUSES)[number];

export const CRITICALITY_LEVELS = ['essential', 'required', 'optional'] as const;
export type CriticalityLevel = (typeof CRITICALITY_LEVELS)[number];

export interface CriticalityRow {
	level: CriticalityLevel;
	underPressure: string;
	neverLoses: string;
}

/** One layer of a scarce resource's bounds, from the request outward. */
export interface BudgetLayer {
	layer: string;
	bound: string;
	counted: CountScope;
	enforcedBy: string;
	status: ChangeStatus;
}

export interface DependencyRow {
	dependency: string;
	reading: string;
	optional: string;
	boundKept: string;
	heldBy: string;
	status: ChangeStatus;
}

export interface AssuranceClaim {
	claim: string;
	kind: AdaptationKind;
	criticality: CriticalityLevel;
	heldBy: string;
	status: SafeguardStatus;
}

/** One billed day of the project, in the provider's units. */
export interface BilledDay {
	day: string;
	invocations: number;
	cpuHours: number;
	originGb: number;
	cpuMsPerInvocation: number;
	originKbPerInvocation: number;
	provisional: boolean;
}

export interface IntentRow {
	work: string;
	waitsFor: string;
	measured: string;
	status: ChangeStatus;
}

export interface ResourceAdaptation {
	criticality: CriticalityRow[];
	layers: BudgetLayer[];
	dependencies: DependencyRow[];
	claims: AssuranceClaim[];
	days: BilledDay[];
	intent: IntentRow[];
}

function oneOf<T extends string>(cell: string, values: readonly T[]): T {
	if (!(values as readonly string[]).includes(cell))
		throw new Error(`${COST_DISCIPLINE_SOURCE}: "${cell}" is not one of ${values}`);
	return cell as T;
}

function rows(body: string, header: string): string[][] {
	return markdownTable(body, header).map((row) => row.map(plain));
}

function number(cell: string): number {
	const value = Number(cell.replace(/,/g, ''));
	if (!Number.isFinite(value)) throw new Error(`${COST_DISCIPLINE_SOURCE}: "${cell}" is not a figure`);
	return value;
}

function subsection(body: string, heading: string): string {
	const start = body.indexOf(`\n### ${heading}\n`);
	if (start < 0) throw new Error(`${COST_DISCIPLINE_SOURCE}: "${SECTION}" has no "${heading}"`);
	const rest = body.slice(start + heading.length + 6);
	const end = rest.search(/\n### /);
	return end < 0 ? rest : rest.slice(0, end);
}

export function readResourceAdaptation(markdown: string): ResourceAdaptation {
	const body = section(markdown, SECTION);
	const criticality = rows(subsection(body, 'Criticality decides what may change'), '| Criticality |').map(
		([level = '', underPressure = '', neverLoses = '']) => ({
			level: oneOf(level, CRITICALITY_LEVELS),
			underPressure,
			neverLoses,
		}),
	);
	const layers = rows(subsection(body, 'Budgets in layers'), '| Layer |').map(
		([layer = '', bound = '', counted = '', enforcedBy = '', status = '']) => ({
			layer,
			bound,
			counted: oneOf(counted, COUNT_SCOPES),
			enforcedBy,
			status: oneOf(status, CHANGE_STATUSES),
		}),
	);
	const dependencies = rows(subsection(body, 'When a dependency is out'), '| Dependency |').map(
		([dependency = '', reading = '', optional = '', boundKept = '', heldBy = '', status = '']) => ({
			dependency,
			reading,
			optional,
			boundKept,
			heldBy,
			status: oneOf(status, CHANGE_STATUSES),
		}),
	);
	const claims = rows(subsection(body, 'What each claim rests on'), '| Claim |').map(
		([claim = '', kind = '', criticality = '', heldBy = '', status = '']) => ({
			claim,
			kind: oneOf(kind, ADAPTATION_KINDS),
			criticality: oneOf(criticality, CRITICALITY_LEVELS),
			heldBy,
			status: oneOf(status, SAFEGUARD_STATUSES),
		}),
	);
	const days = rows(subsection(body, 'Units per billed day'), '| Day |').map(
		([day = '', invocations = '', cpu = '', origin = '', msPerRun = '', kbPerRun = '', reading = '']) => ({
			day,
			invocations: number(invocations),
			cpuHours: number(cpu),
			originGb: number(origin),
			cpuMsPerInvocation: number(msPerRun),
			originKbPerInvocation: number(kbPerRun),
			provisional: oneOf(reading, ['settled', 'provisional'] as const) === 'provisional',
		}),
	);
	const intent = rows(subsection(body, 'Intent-driven execution'), '| Work |').map(
		([work = '', waitsFor = '', measured = '', status = '']) => ({
			work,
			waitsFor,
			measured,
			status: oneOf(status, CHANGE_STATUSES),
		}),
	);
	if (
		criticality.length !== CRITICALITY_LEVELS.length ||
		layers.length === 0 ||
		dependencies.length === 0 ||
		claims.length === 0 ||
		days.length === 0 ||
		intent.length === 0
	)
		throw new Error(`${COST_DISCIPLINE_SOURCE}: "${SECTION}" no longer reads`);
	return { criticality, layers, dependencies, claims, days, intent };
}

/** Resource-adaptive operation as the canonical page states it now. */
export function resourceAdaptation(): ResourceAdaptation {
	const markdown = getRawMarkdown(COST_DISCIPLINE_SOURCE);
	if (markdown === null) throw new Error(`${COST_DISCIPLINE_SOURCE} is not in the docs bundle`);
	return readResourceAdaptation(markdown);
}
