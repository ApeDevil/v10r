import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const own = (file: string) => JSON.parse(readFileSync(join(import.meta.dir, file), 'utf8'));
const carried = Bun.spawnSync(['bun', join(import.meta.dir, '../foundations-adoption/carry-along.ts'), 'intelligence']);
if (!carried.success) throw new Error(carried.stderr.toString());

const { records, exercised_in_part } = own('trials.json') as {
	records: { id: string }[];
	exercised_in_part: Record<string, string>;
};
const trial = new Map([
	...Object.entries(exercised_in_part).map(([id, inside]) => [id, `in part, inside ${inside}`] as const),
	...records.map(({ id }) => [id, 'own trial and retest'] as const),
]);
const rows = (JSON.parse(carried.stdout.toString()) as { id: string }[]).map((row) => ({
	...row,
	trial: trial.get(row.id) ?? 'none',
}));
const unknown = [...trial.keys()].filter((id) => !rows.some((row) => row.id === id));
if (unknown.length > 0) throw new Error(`not an Intelligence record: ${unknown.join(', ')}`);

console.log(JSON.stringify(rows, null, '\t'));
