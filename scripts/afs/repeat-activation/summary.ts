import type { VisitLine } from './run.ts';

export function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = sorted.length >> 1;
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const cell = (values: number[]) =>
	values.length
		? `${median(values).toFixed(1)} [${Math.min(...values).toFixed(1)}–${Math.max(...values).toFixed(1)}]`
		: '–';

export function summarize(lines: VisitLine[]): string {
	const arms = new Map<string, VisitLine[]>();
	for (const line of lines) {
		const key = `${line.cpu}× | ${line.build} | ${line.variant} | ${line.mode}`;
		arms.set(key, [...(arms.get(key) ?? []), line]);
	}
	const rows = [
		'| CPU | build | variant | mode | what | n | code | mount | shown | drawn | frames before mount | scan | entries |',
		'|---|---|---|---|---|---|---|---|---|---|---|---|---|',
	];
	const others = [
		'',
		'| CPU | build | variant | mode | import() of loaded code | heap open KB | heap closed KB | page errors |',
		'|---|---|---|---|---|---|---|---|',
	];
	for (const [key, arm] of [...arms].sort(([a], [b]) => a.localeCompare(b))) {
		for (const unit of ['panel', 'tool'] as const) {
			const samples = arm.flatMap((line) => line.samples.filter((sample) => sample.unit === unit));
			const of = (field: 'codeMs' | 'mountMs' | 'shownMs' | 'drawnMs' | 'framesBeforeMount' | 'scanMs') =>
				cell(samples.map((sample) => sample[field]));
			rows.push(
				`| ${key} | reopen ${unit} | ${samples.length} | ${of('codeMs')} | ${of('mountMs')} | ${of('shownMs')} | ${of('drawnMs')} | ${of('framesBeforeMount')} | ${of('scanMs')} | ${median(samples.map((sample) => sample.resourceEntries))} |`,
			);
		}
		const switches = arm.flatMap((line) => line.switches);
		rows.push(
			`| ${key} | tab return | ${switches.length} | – | – | ${cell(switches.map((s) => s.shownMs))} | – | – | – | – |`,
		);
		others.push(
			`| ${key} | ${cell(arm.flatMap((line) => line.reimportMs))} | ${cell(arm.map((line) => line.heapKb.open))} | ${cell(arm.map((line) => line.heapKb.closed))} | ${arm.flatMap((line) => line.errors).length} |`,
		);
	}
	return [...rows, ...others].join('\n');
}
