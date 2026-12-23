import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SUPPLY_BENCHMARK, supplyFindings } from './index.ts';

const report = readFileSync('scripts/afs/playground-benchmark/results/report.md', 'utf8');

function row(section: string, start: string): string[] {
	const from = report.indexOf(section);
	expect(from, section).toBeGreaterThan(-1);
	const line = report
		.slice(from)
		.split('\n')
		.find((candidate) => candidate.startsWith(start));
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
		expect(SUPPLY_BENCHMARK.firstNotesMs).toEqual(times(phone, 'first activation P2'));
		expect(SUPPLY_BENCHMARK.repeatSheetMs).toEqual(times('### N0 · 1440x900 · C0', 'repeat activation P1 (S9)'));
	});

	it('says how each figure is known, in every language', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const findings = supplyFindings(locale);
			expect(findings.measures.every((measure) => measure.basis.length > 0)).toBe(true);
			expect(findings.rules).toHaveLength(5);
		}
		expect(supplyFindings('en').verdict).toContain('15.2 kB');
	});
});
