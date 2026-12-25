import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const carried = Bun.spawnSync([
	'bun',
	join(import.meta.dir, '../foundations-adoption/carry-along.ts'),
	'identity-safety',
]);
if (!carried.success) throw new Error(carried.stderr.toString());

const { needs } = JSON.parse(readFileSync(join(import.meta.dir, 'trials.json'), 'utf8')) as {
	needs: { need: string; ids: string[] }[];
};
const tried = new Map(needs.flatMap(({ need, ids }) => ids.map((id) => [id, need] as const)));
const rows = JSON.parse(carried.stdout.toString()) as { id: string }[];
const unknown = [...tried.keys()].filter((id) => !rows.some((row) => row.id === id));
if (unknown.length > 0) throw new Error(`not an Identity & Safety record: ${unknown.join(', ')}`);

console.log(
	JSON.stringify(
		rows.map((row) => ({ ...row, trial: tried.get(row.id) ?? 'none' })),
		null,
		'\t',
	),
);
