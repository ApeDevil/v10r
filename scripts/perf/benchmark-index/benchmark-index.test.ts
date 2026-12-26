import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import recorded from './benchmark-index.json';
import { type Benchmark, compareCount, indexProblems } from './benchmark-index.ts';
import { asOnePose, COUNTED_BENCHMARKS, outlinesWritten } from './counted-benchmarks.ts';
import { PLANTED_REGRESSIONS } from './planted-regressions.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
const benchmarks = recorded as Benchmark[];
const counted = Object.keys(COUNTED_BENCHMARKS);
const exists = (path: string) => existsSync(join(ROOT, path));

describe('the benchmark index', () => {
	it('names each benchmark once, counts only what repeats and points at files that exist', () => {
		expect(indexProblems(benchmarks, counted, exists)).toEqual([]);
	});

	it('gives every command it names a script or a file', () => {
		const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
			scripts: Record<string, string>;
		};
		const missing = benchmarks.flatMap(({ command }) => {
			const files = command.split(' ').filter((word) => /\.(ts|mjs)$/.test(word) && !exists(word));
			const [, script] = /^bun run ([\w:]+)(?: |$)/.exec(command) ?? [];
			return script && !scripts[script] ? [...files, script] : files;
		});
		expect(missing).toEqual([]);
	});

	const measured = benchmarks.find(({ id }) => id === 'mcp-answer-bytes') as Benchmark;
	const timed = benchmarks.find(({ kind }) => kind === 'timing') as Benchmark;
	it.each([
		['the same id twice', [measured, measured], ['mcp-answer-bytes']],
		['a time with a baseline that is compared', [{ ...measured, kind: 'timing' as const }], ['mcp-answer-bytes']],
		['a time held by a gate', [{ ...timed, gate: 'package.json' }], []],
		['a baseline nobody counts', [measured], []],
		['a count without a baseline', [timed], ['mcp-answer-bytes']],
	])('refuses %s', (_, rows, counts) => {
		expect(indexProblems(rows, counts, () => true)).not.toEqual([]);
	});

	it('refuses a file that is gone', () => {
		expect(indexProblems([timed], [], () => false)).not.toEqual([]);
	});
});

describe('a comparison', () => {
	const fewer = { value: 100, unit: 'bytes', better: 'less' as const };
	const more = { value: 75, unit: 'requests', better: 'more' as const };

	it('has no tolerance: one step the wrong way is worse', () => {
		expect([99, 100, 101].map((value) => compareCount(fewer, value))).toEqual(['better', 'equal', 'worse']);
		expect([74, 75, 76].map((value) => compareCount(more, value))).toEqual(['worse', 'equal', 'better']);
	});

	it('refuses a count that was not measured', () => {
		expect(() => compareCount(fewer, Number.NaN)).toThrow();
	});

	it('finds the value before each improvement worse', () => {
		const improved = benchmarks.flatMap(({ count }) => (count?.before === undefined ? [] : [count]));
		expect(improved.length).toBeGreaterThan(0);
		for (const count of improved) expect(compareCount(count, count.before as number)).toBe('worse');
	});

	it('notices an unfold drawn as one pose', () => {
		const row = benchmarks.find(({ id }) => id === 'glyph-unfold-outlines') as Benchmark;
		expect(compareCount(row.count as NonNullable<Benchmark['count']>, outlinesWritten(asOnePose))).toBe('worse');
	});
});

describe('the planted regressions', () => {
	it('worsen every counted benchmark at least once', () => {
		expect([...new Set(PLANTED_REGRESSIONS.flatMap(({ worsens }) => worsens))].sort()).toEqual([...counted].sort());
	});

	it.each(PLANTED_REGRESSIONS)('$file still holds the place once: $what', ({ file, from }) => {
		expect(readFileSync(join(ROOT, file), 'utf8').split(from)).toHaveLength(2);
	});
});
