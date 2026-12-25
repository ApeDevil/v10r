/**
 * A runner's report, and how it becomes ledger observations. Pure: the reporters
 * (`scripts/patterns/evidence-reporter.ts` for Vitest, `scripts/patterns/bun-evidence.ts` for
 * `bun test`, `scripts/patterns/playwright-evidence-reporter.ts` for Playwright) write a report, `scripts/patterns/verify-evidence.ts` reads it, and this module decides
 * what may be recorded.
 *
 * Execution snapshot. BEFORE any test runs, the reporter captures, per declared evidence of its lane:
 * the declaration digest, the verification scope digest (kind, file, test identities, covers,
 * environments, runner), the content identity (code refs, evidence file, `dependsOn`, package
 * versions) and the text digest of every covered invariant. The report carries one run identity.
 * When the report is recorded, every entry's snapshot is compared with today's: a result is bound only
 * to the meaning, scope and files it ran against. If any of them changed after the run started, the
 * result is NOT recorded (the previous observation stays and goes stale on its own) and the entry is
 * listed as unbound — an invariant changed after execution never inherits the earlier result.
 *
 * Report integrity. A report says which run it is (`run`), and whether that run finished: the
 * reporter writes `status: 'running'` when the run starts (replacing any earlier report) and
 * `finished` only at its end, so a crashed or killed run leaves a report that is refused, never an
 * older report that looks current. An interrupted run is refused as a whole: it records nothing
 * rather than replacing results with partial ones.
 */
import { createHash } from 'node:crypto';
import { aggregate, type ReportedModule } from './aggregate.ts';
import type { EvidenceIdentity } from './content-identity.ts';
import {
	globalInvariantId,
	LEDGER_FORMAT,
	type LedgerObservation,
	laneOf,
	type PatternEvidence,
	RUN_ID,
	type VerificationLane,
	type VerificationLedger,
} from './evidence-model.ts';

export const RUN_REPORT_FORMAT = 2;

/** What one evidence entry was when the run started. */
export interface EvidenceSnapshot extends EvidenceIdentity {
	/** Digest of the whole declaration as authored. */
	declaration: string;
	/** Digest of what the result is about: kind, path, test identities, covers, environments, runner. */
	scope: string;
	/** Text digest per covered invariant (global id). */
	invariants: Record<string, string>;
}

export interface RunReport {
	format: typeof RUN_REPORT_FORMAT;
	lane: Extract<VerificationLane, 'vitest' | 'bun' | 'playwright'>;
	/** One identity per run (a UUID). `--run` passes its own and accepts only a report carrying it. */
	run: string;
	status: 'running' | 'finished';
	startedAt: string;
	finishedAt?: string;
	/** `passed` | `failed` | `interrupted` (Vitest's end reason; `bun test` maps its exit status). */
	reason?: string;
	runner: string;
	runtime: string;
	platform: string;
	/** True when the run was filtered (files or a name pattern): absent tests then mean "not selected". */
	filtered: boolean;
	unhandledErrors: string[];
	/** Captured before any test ran; absent entries were declared after the run started. */
	snapshot: Record<string, EvidenceSnapshot>;
	modules: ReportedModule[];
	/** A reporter that could not do its job says so here; the report is then refused. */
	problem?: string;
}

const WHOLE_FILE_FLAGS = new Set([
	'--fully-parallel',
	'--global-timeout',
	'--headed',
	'--max-failures',
	'--output',
	'--pass-with-no-tests',
	'--quiet',
	'--repeat-each',
	'--retries',
	'--timeout',
	'--trace',
	'--workers',
	'-j',
	'-x',
]);
const FOCUSED_TEST = /\.\s*only\b/;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export const holdsFocusedTest = (source: string) => FOCUSED_TEST.test(source);

export interface BrowserSelection {
	commandLine: readonly string[];
	/** Name filters of the resolved configuration, its projects included. */
	greps: readonly (RegExp | RegExp[] | null)[];
	baseURLs: readonly (string | undefined)[];
	sources: readonly string[];
	sharded: boolean;
	/** Watch mode, UI mode and editors pick tests without a trace in the command line. */
	interactive: boolean;
}

const selectsEverything = (grep: RegExp | RegExp[] | null) => grep === null || String(grep) === '/.*/';

const isLoopback = (url: string | undefined) =>
	url !== undefined && URL.canParse(url) && LOOPBACK_HOSTS.has(new URL(url).hostname);

/**
 * Why a Playwright run may not be reported, or null when whole files ran against a local app.
 * Playwright drops unselected tests without a trace, so an argument not known to keep files whole is refused.
 */
export function unreportableBrowserRun(selection: BrowserSelection): string | null {
	const { commandLine, greps, baseURLs, sources, sharded, interactive } = selection;
	const [command, ...args] = commandLine;
	if (command !== 'test') return 'it was not started by `playwright test`';
	if (interactive) return 'its tests were picked interactively';
	if (sharded) return 'the configuration runs one shard';
	const selective = args.find((argument) =>
		argument.startsWith('-') ? !WHOLE_FILE_FLAGS.has(argument.split('=')[0]) : /:\d+/.test(argument),
	);
	if (selective) return `\`${selective}\` may leave out tests of a file`;
	if (!greps.every(selectsEverything)) return 'the configuration filters tests by name';
	if (sources.some(holdsFocusedTest)) return 'a file focuses tests with `.only`';
	if (!baseURLs.every(isLoopback)) return 'it tested an address outside this machine';
	return null;
}

/** Bun counts an error outside a test in its exit status only, and drops the tests of that group. */
export function untracedBunFailure(status: number, modules: readonly ReportedModule[]): string | undefined {
	const traced = modules.some((module) => module.tests.some((test) => test.state === 'failed'));
	return status === 0 || traced ? undefined : `bun test exited ${status} but reported no failed test`;
}

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

export function snapshotOf(
	entry: PatternEvidence,
	identity: EvidenceIdentity,
	invariantDigest: (id: string) => string | undefined,
): EvidenceSnapshot {
	const { ref: _ref, record: _record, ...declaration } = entry;
	return {
		...identity,
		declaration: digest(declaration),
		scope: digest([
			entry.kind,
			entry.path,
			entry.tests ?? null,
			entry.covers,
			entry.environments,
			entry.runner ?? null,
		]),
		invariants: Object.fromEntries(
			entry.covers.map((c) => {
				const id = globalInvariantId(entry.record, c.invariant);
				return [id, invariantDigest(id) ?? 'unknown'];
			}),
		),
	};
}

/**
 * Why a report cannot be recorded at all, or [] when it can. `expectedRun` is the run identity the
 * caller started (`--run`); without it, any finished report of the lane is accepted.
 */
export function reportProblems(report: unknown, lane: RunReport['lane'], expectedRun?: string): string[] {
	if (typeof report !== 'object' || report === null) return ['no report'];
	const r = report as Partial<RunReport>;
	const problems: string[] = [];
	if (r.format !== RUN_REPORT_FORMAT) problems.push(`report format ${String(r.format)} is not ${RUN_REPORT_FORMAT}`);
	if (r.lane !== lane) problems.push(`report is for lane ${String(r.lane)}, not ${lane}`);
	if (!RUN_ID.test(r.run ?? '')) problems.push('report has no run identity');
	if (expectedRun !== undefined && r.run !== expectedRun) {
		problems.push(
			`report is from run ${String(r.run)}, not the requested run ${expectedRun}: an earlier report is never reused`,
		);
	}
	if (r.status !== 'finished')
		problems.push('the run did not finish (crashed, killed or still running): nothing is recorded');
	if (r.reason === 'interrupted') problems.push('the run was interrupted: nothing is recorded, earlier results stay');
	if (r.problem) problems.push(r.problem);
	if (typeof r.snapshot !== 'object' || r.snapshot === null) problems.push('report has no execution snapshot');
	if (!Array.isArray(r.modules)) problems.push('report has no modules');
	return problems;
}

/** Why one entry's result cannot be bound to today's declaration, or null when it can. */
export function bindingProblem(before: EvidenceSnapshot | undefined, now: EvidenceSnapshot): string | null {
	if (!before) return 'declared after the run started';
	if (before.declaration !== now.declaration || before.scope !== now.scope) {
		return 'its declaration or verification scope changed after the run started';
	}
	const changed = Object.keys({ ...before.invariants, ...now.invariants }).filter(
		(id) => before.invariants[id] !== now.invariants[id],
	);
	if (changed.length > 0) {
		return `the meaning of ${changed.join(', ')} changed after the run started: the result answers the old text`;
	}
	if (before.identity !== now.identity) return 'its files or packages changed after the run started';
	return null;
}

export interface RecordInput {
	ledger: VerificationLedger;
	report: RunReport;
	/** Every declared evidence (all lanes; only `report.lane`'s are recorded). */
	evidence: readonly PatternEvidence[];
	/** Today's snapshot per evidence ref. */
	now: Readonly<Record<string, EvidenceSnapshot>>;
	provenance: LedgerObservation['provenance'];
	note: string;
}

export interface RecordOutcome {
	ledger: VerificationLedger;
	/** Observations that changed (an identical outcome keeps the earlier observation byte for byte). */
	recorded: number;
	/** Entries of this lane that ran but could not be bound, with why. Nothing of theirs was recorded. */
	unbound: string[];
}

/** Outcome fields: an observation that matches on all of them is kept as it was (no churn). */
const outcome = (o: LedgerObservation) =>
	JSON.stringify([
		o.result,
		o.counts,
		o.missing,
		o.failures,
		o.contentIdentity,
		o.packages,
		o.invariantDigests,
		o.observed.environments,
		o.covers,
		o.declaredEnvironments,
	]);

/**
 * Record one finished report into the ledger. Throws when the report itself is refused
 * (`reportProblems`): the caller must not fall back to an older report.
 */
export function recordRun(input: RecordInput): RecordOutcome {
	const { report } = input;
	const problems = reportProblems(report, report.lane);
	if (problems.length > 0) throw new Error(`report refused: ${problems.join('; ')}`);
	const byKey = new Map(input.ledger.observations.map((o) => [`${o.evidence}\u0000${o.lane}`, o]));
	const unbound: string[] = [];
	let recorded = 0;
	for (const entry of input.evidence) {
		if (laneOf(entry) !== report.lane) continue;
		const module = report.modules.find((m) => m.file === entry.path);
		if (!module) continue; // not in this run: keep whatever was observed before
		const before = report.snapshot[entry.ref];
		const now = input.now[entry.ref];
		const problem = now ? bindingProblem(before, now) : 'no longer declared';
		if (problem || !before) {
			unbound.push(`${entry.ref}: ${problem}`);
			continue;
		}
		const observation: LedgerObservation = {
			evidence: entry.ref,
			record: entry.record,
			kind: entry.kind,
			lane: report.lane,
			...aggregate(module, entry.tests, {
				interrupted: false,
				unhandledErrors: report.unhandledErrors,
			}),
			covers: entry.covers,
			declaredEnvironments: entry.environments,
			observed: {
				runner: report.runner,
				runtime: report.runtime,
				platform: report.platform,
				environments: module.environments,
			},
			executedAt: report.finishedAt ?? report.startedAt,
			contentIdentity: before.identity,
			packages: before.packages,
			// The digests of the meaning the run executed against, from the snapshot — never re-read now.
			invariantDigests: before.invariants,
			provenance: input.provenance,
			run: report.run,
		};
		const key = `${entry.ref}\u0000${report.lane}`;
		const previous = byKey.get(key);
		if (!previous || previous.run === undefined || outcome(previous) !== outcome(observation)) {
			byKey.set(key, observation);
			recorded++;
		}
	}
	const declared = new Set(input.evidence.map((entry) => entry.ref));
	const observations = [...byKey.values()]
		.filter((o) => declared.has(o.evidence))
		.sort((a, b) => (a.evidence === b.evidence ? a.lane.localeCompare(b.lane) : a.evidence.localeCompare(b.evidence)));
	return { ledger: { format: LEDGER_FORMAT, note: input.note, observations }, recorded, unbound };
}
