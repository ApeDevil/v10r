import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SUPPLY_BENCHMARK, supplyFindings } from './index.ts';

const report = readFileSync('scripts/afs/playground-benchmark/results/3c2388c/report.md', 'utf8');

function row(section: string, start: string, text = report): string[] {
	const lines = text.split('\n');
	const from = lines.findIndex((line) => line.startsWith(section));
	expect(from, section).toBeGreaterThan(-1);
	const rest = lines.slice(from + 1);
	const end = rest.findIndex((line) => line.startsWith('#'));
	const line = rest.slice(0, end === -1 ? undefined : end).find((candidate) => candidate.startsWith(start));
	if (!line) throw new Error(`no row ${start} under ${section}`);
	return line
		.split('|')
		.slice(1, -1)
		.map((cell) => cell.trim());
}

const pair = (eager: string, adaptive: string) => ({
	eager: Number.parseFloat(eager),
	adaptive: Number.parseFloat(adaptive),
});

describe('supply findings', () => {
	it('reads a measure only from the section it is named under', () => {
		const text = '## First\n| other | 1 |\n## Second\n| wanted | 2 |';
		expect(() => row('## First', '| wanted |', text)).toThrow('no row | wanted | under ## First');
		expect(row('## Second', '| wanted |', text)).toEqual(['wanted', '2']);
	});

	it('publishes the figures of the generated benchmark report', () => {
		const startup = row('## Bytes (N0)', '| C0 | 390x844 | startup |');
		const wholeTask = row('## Bytes (N0)', '| C0 | 390x844 | session |');
		expect(SUPPLY_BENCHMARK.startupKb).toEqual(pair(startup[3], startup[4]));
		expect(-SUPPLY_BENCHMARK.startupSavedKb).toBe(Number(startup[5].replace('−', '-')));
		expect(SUPPLY_BENCHMARK.startupRequests).toEqual(pair(startup[6], startup[7]));
		expect(SUPPLY_BENCHMARK.sessionKb).toEqual(pair(wholeTask[3], wholeTask[4]));
		expect(report).toContain(`${SUPPLY_BENCHMARK.trials} completed`);

		const phone = '### N1 · 390x844 · C0';
		const times = (section: string, metric: string) => {
			const cells = row(section, `| ${metric} |`);
			return pair(cells[1], cells[3]);
		};
		expect(SUPPLY_BENCHMARK.readyMs).toEqual(times(phone, 'shell ready'));
		expect(SUPPLY_BENCHMARK.firstSheetMs).toEqual(times(phone, 'first activation P1'));
		expect(SUPPLY_BENCHMARK.firstNotesMs).toEqual(times(phone, 'first activation P2 with its preview'));
		expect(SUPPLY_BENCHMARK.repeatSheetMs).toEqual(times('### N0 · 1440x900 · C0', 'repeat activation P1 (S9)'));
	});

	it('says how each figure is known, in every language', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const findings = supplyFindings(locale);
			expect(findings.measures.every((measure) => measure.basis.length > 0)).toBe(true);
			expect(findings.rules).toHaveLength(5);
		}
		expect(supplyFindings('en').verdict).toContain('13.6 kB');
	});
});
