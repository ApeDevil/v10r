import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import budgets from '../../../src/lib/server/perf/budgets.json';
import countLimits from './count-limits.json';
import recorded from './held-results.json';
import { breaksLimit, type CountLimit, guardProblems, type HeldResult } from './held-results.ts';
import { discoveryCounts, mcpAnswerBytes } from './measure-counts.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
const limits = countLimits as Record<keyof typeof countLimits, CountLimit>;
const results = recorded as HeldResult[];
const readFile = (path: string) => (existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), 'utf8') : null);

/** The commands of `validate` and `validate:build`, with the scripts they call written out. */
function gateCommands(): string {
	const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
		scripts: Record<string, string>;
	};
	const written = new Set<string>();
	const writeOut = (name: string) => {
		if (written.has(name) || !scripts[name]) return;
		written.add(name);
		for (const [, called] of scripts[name].matchAll(/bun run ([\w:-]+)/g)) writeOut(called);
	};
	writeOut('validate');
	writeOut('validate:build');
	const commands = [...written].map((name) => scripts[name]).join('\n');
	return commands.includes('biome ci') ? `${commands}\nbiome.json` : commands;
}

describe('a count limit', () => {
	it.each(
		Object.entries(limits),
	)('%s passes the accepted count and fails the one before the improvement', (_, limit) => {
		expect(breaksLimit(limit, limit.accepted)).toBe(false);
		expect(breaksLimit(limit, limit.limit)).toBe(false);
		expect(breaksLimit(limit, limit.limit + (limit.bound === 'most' ? 1 : -1))).toBe(true);
		expect(breaksLimit(limit, limit.before)).toBe(true);
	});

	it('refuses a count nobody measured', () => {
		expect(() => breaksLimit(limits.mcpAnswerBytes, Number.NaN)).toThrow('not measured');
	});

	it('on the files an ordinary route starts with fails the count before #410', () => {
		expect(budgets.ceilings.median_route_files).toBeLessThan(124);
	});
});

describe('the measured counts of this tree', () => {
	it('keep Pattern MCP answers small', () => {
		const bytes = mcpAnswerBytes();
		expect(breaksLimit(limits.mcpAnswerBytes, bytes), `${bytes} ${limits.mcpAnswerBytes.unit}`).toBe(false);
	});

	it('keep the right record first and unclear requests open', () => {
		const counts = discoveryCounts();
		for (const name of ['rightRecordFirst', 'ambiguousAdopted'] as const)
			expect(breaksLimit(limits[name], counts[name]), `${counts[name]} ${limits[name].unit}`).toBe(false);
	}, 30_000);
});

describe('the complexity limit of the decision engine', () => {
	const ENGINE = 'pattern-library/architecture-engineering/explore.ts';
	const nested = (depth: number) =>
		`export function decide(n: number) {\n${'if (n > 0) {\n'.repeat(depth)}return n;\n${'}\n'.repeat(depth)}return 0;\n}\n`;
	const lint = (path: string, source: string) => {
		const project = mkdtempSync(join(tmpdir(), 'v10r-complexity-'));
		try {
			copyFileSync(join(ROOT, 'biome.json'), join(project, 'biome.json'));
			mkdirSync(join(project, dirname(path)), { recursive: true });
			writeFileSync(join(project, path), source);
			const { status, stdout, stderr } = spawnSync(
				join(ROOT, 'node_modules/.bin/biome'),
				['lint', '--vcs-enabled=false', path],
				{ cwd: project, encoding: 'utf8' },
			);
			return { status, report: `${stdout}${stderr}` };
		} finally {
			rmSync(project, { recursive: true });
		}
	};

	it('accepts four nested conditions and refuses five', () => {
		expect(lint(ENGINE, nested(4))).toMatchObject({ status: 0, report: expect.stringContaining('Checked 1 file') });
		expect(lint(ENGINE, nested(5))).toMatchObject({
			status: 1,
			report: expect.stringContaining('Excessive complexity of 15 detected (max: 12)'),
		});
	});

	it('applies to the engine alone', () => {
		expect(lint('pattern-library/architecture-engineering/index.ts', nested(5)).status).toBe(0);
	});
});

describe('the results of the three excellence programs', () => {
	const commands = gateCommands();

	const goalsFrom = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, at) => first + at);

	it('cover every goal of #397 and #465 and all of #506 before #543, each once, in ten disciplines', () => {
		expect(results.map((result) => result.goal).sort()).toEqual([
			...goalsFrom(398, 445),
			...goalsFrom(466, 475),
			...goalsFrom(507, 542),
		]);
		expect(new Set(results.map((result) => result.discipline)).size).toBe(10);
	});

	it.each(results)('#$goal still has what holds it: $result', (result) => {
		expect(guardProblems(result, readFile, commands)).toEqual([]);
	});

	const held: HeldResult = { goal: 1, discipline: 'any', result: 'any', heldBy: 'gate', guards: ['src/a.test.ts'] };
	it.each([
		['is gone', held, null],
		['is switched off', held, `it.${'skip'}('holds', () => {})`],
		['no gate runs', { ...held, guards: ['scripts/perf/probe.ts'] }, ''],
		['no gate runs', { ...held, guards: ['src/a.redis.test.ts'] }, ''],
		['without a guard', { ...held, guards: [] }, ''],
		['without a reason', { ...held, heldBy: 'advisory' as const }, ''],
	])('are reported when a guard %s', (problem, result, text) => {
		expect(guardProblems(result, () => text, commands).join()).toContain(problem);
	});

	it('are not reported when the guard runs whole', () => {
		expect(guardProblems(held, () => "it('holds', () => {})", commands)).toEqual([]);
	});
});
