/**
 * How one evidence entry's tests become one ledger result (POE Slice 5). Pure: the reporter
 * (`scripts/patterns/evidence-reporter.ts`) captures what Vitest knows, this decides what it means.
 *
 * Six outcomes are kept apart, never folded into a pass: ordinary passes, ordinary failures,
 * expected failures that failed as expected, `.fails` tests that unexpectedly passed, skipped
 * tests, and declared tests that are missing from the run. Precedence, strongest first:
 * failed (a failure or an unexpected pass) > incomplete (module or hook errors, an unhandled
 * error anywhere in the run, an interrupted run, a declared test missing) > not-run > skipped >
 * expected-failure > passed. A mix of passes and expected failures is `expected-failure`: the
 * selection demonstrates a known defect, so it never verifies anything.
 */
import { type LedgerObservation, type ObservationCounts, TEST_IDENTITY_SEPARATOR } from './evidence-model.ts';

export interface ReportedTest {
	/** Describe titles, then the test title. */
	path: string[];
	state: 'passed' | 'failed' | 'skipped' | 'pending';
	mode: 'run' | 'only' | 'skip' | 'todo';
	/** Runner metadata (`test.fails`), not a source scan. */
	fails: boolean;
	errors: string[];
}

export interface ReportedModule {
	file: string;
	project: string;
	environments: string[];
	state: string;
	/** Module-level errors (import failures, afterAll/beforeAll at module scope) and suite hook errors. */
	errors: string[];
	tests: ReportedTest[];
}

/** The tests of a module an evidence entry selects, with the declared identities that matched nothing. */
export function selectTests(module: ReportedModule, declared: readonly string[] | undefined) {
	const name = (path: string[]) => path.join(TEST_IDENTITY_SEPARATOR);
	if (!declared) return { selected: module.tests, missing: [] as string[] };
	const selected = module.tests.filter((test) =>
		declared.some(
			(identity) => name(test.path) === identity || name(test.path).startsWith(`${identity}${TEST_IDENTITY_SEPARATOR}`),
		),
	);
	const missing = declared.filter(
		(identity) =>
			!module.tests.some(
				(test) => name(test.path) === identity || name(test.path).startsWith(`${identity}${TEST_IDENTITY_SEPARATOR}`),
			),
	);
	return { selected, missing };
}

/** Aggregate one evidence entry's tests. Expected failures never contribute to a pass. */
export function aggregate(
	module: ReportedModule,
	declared: readonly string[] | undefined,
	run: { interrupted: boolean; unhandledErrors: readonly string[] },
): Pick<LedgerObservation, 'result' | 'counts' | 'missing' | 'failures'> {
	const { selected, missing } = selectTests(module, declared);
	const counts: ObservationCounts = {
		passed: 0,
		failed: 0,
		expectedFailures: 0,
		unexpectedPasses: 0,
		skipped: 0,
		missing: missing.length,
	};
	const failures: string[] = [
		...module.errors,
		...run.unhandledErrors.map((error) => `unhandled error in the run: ${error}`),
	];
	for (const test of selected) {
		const label = test.path.join(TEST_IDENTITY_SEPARATOR);
		if (test.mode === 'skip' || test.mode === 'todo' || test.state === 'skipped' || test.state === 'pending')
			counts.skipped++;
		else if (test.fails) {
			// Vitest reports a `.fails` test that failed as passed, and one that passed as failed.
			if (test.state === 'passed') counts.expectedFailures++;
			else {
				counts.unexpectedPasses++;
				failures.push(`${label}: expected to fail, but passed`);
			}
		} else if (test.state === 'passed') counts.passed++;
		else {
			counts.failed++;
			failures.push(`${label}: ${test.errors[0] ?? 'failed'}`);
		}
	}
	const result: LedgerObservation['result'] =
		counts.failed + counts.unexpectedPasses > 0
			? 'failed'
			: module.errors.length > 0 || run.unhandledErrors.length > 0 || run.interrupted || counts.missing > 0
				? 'incomplete'
				: selected.length === 0
					? 'not-run'
					: counts.skipped > 0
						? 'skipped'
						: counts.expectedFailures > 0
							? 'expected-failure'
							: 'passed';
	return { result, counts, missing, failures };
}
