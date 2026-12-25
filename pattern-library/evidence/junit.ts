/**
 * `bun test`'s JUnit report as the modules the aggregation reads. Pure.
 *
 * Bun's JUnit reporter nests one `<testsuite>` per file, then one per `describe`, then `<testcase>`
 * elements; a failing test has a `<failure>` child, a skipped or todo test a `<skipped>` child. The
 * suite path of a test is the chain of describe names under its file, exactly as the registry's test
 * identities spell it (`describe > test`).
 *
 * Known limit (bun 1.4): `test.failing` is reported as an ordinary pass when it fails as expected, and
 * a `.failing` test that passes is reported as a failure. The report alone cannot tell an expected
 * failure from a pass, so `bun-evidence.ts` refuses to read a file that uses `.failing` as a pass
 * (`EXPECTED_FAILURE_UNREADABLE`).
 */
import type { ReportedModule, ReportedTest } from './aggregate.ts';

export const EXPECTED_FAILURE_UNREADABLE =
	"bun's JUnit report does not mark test.failing: an expected failure cannot be told from a pass, so this file is not recorded as passing";

export const FOCUSED_TESTS_UNREADABLE =
	"bun's JUnit report leaves out the tests that .only did not pick, so this file is not recorded as passing";

const decode = (text: string) =>
	text
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&#10;/g, '\n')
		.replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
		.replace(/&amp;/g, '&');

function attributes(tag: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const match of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) out[match[1]] = decode(match[2]);
	return out;
}

/**
 * Parse the report. `base` is the directory `bun test` ran in, relative to the repository root
 * (`mcp`), so a module's `file` matches the registry's evidence path (`mcp/server.test.ts`).
 */
export function modulesFromJunit(xml: string, base: string, environment = 'bun'): ReportedModule[] {
	const modules: ReportedModule[] = [];
	const suites: string[] = [];
	let module: ReportedModule | null = null;
	let test: ReportedTest | null = null;
	for (const match of xml.matchAll(/<(\/?)(testsuites|testsuite|testcase|failure|error|skipped)\b([^>]*?)(\/?)>/g)) {
		const [, closing, name, rest, selfClosing] = match;
		const attrs = attributes(rest);
		if (name === 'testsuite' && !closing) {
			if (suites.length === 0 && !module) {
				module = {
					file: `${base}/${attrs.file ?? attrs.name}`.replace(/^\.?\//, ''),
					project: 'bun',
					environments: [environment],
					state: 'passed',
					errors: [],
					tests: [],
				};
				modules.push(module);
				suites.push('');
			} else suites.push(attrs.name ?? '');
			if (selfClosing) suites.pop();
		} else if (name === 'testsuite' && closing) {
			suites.pop();
			if (suites.length === 0) module = null;
		} else if (name === 'testcase' && !closing && module) {
			test = { path: [...suites.slice(1), attrs.name ?? ''], state: 'passed', mode: 'run', fails: false, errors: [] };
			module.tests.push(test);
			if (selfClosing) test = null;
		} else if (name === 'testcase' && closing) {
			test = null;
		} else if ((name === 'failure' || name === 'error') && !closing && test) {
			test.state = 'failed';
			test.errors.push((attrs.message ?? attrs.type ?? 'failed').split('\n')[0]);
			if (module) module.state = 'failed';
		} else if (name === 'skipped' && !closing && test) {
			test.state = 'skipped';
			test.mode = attrs.message === 'TODO' ? 'todo' : 'skip';
		}
	}
	return modules;
}
