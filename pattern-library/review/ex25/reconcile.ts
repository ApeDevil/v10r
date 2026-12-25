import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const review = join(import.meta.dir, '..');
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

interface TrialRow {
	id?: string;
	ids?: string[];
	need?: string;
}

const registry = read(join(review, '../registry.json')) as {
	categories: { id: string; group: string }[];
	patterns: { id: string; kind: string; category: string }[];
};
const groupOf = new Map(registry.categories.map(({ id, group }) => [id, group]));
const recordIds = new Set(registry.patterns.map(({ id }) => id));
const seen = new Map<string, { trial?: string; part?: string; assessed?: string; benchmark?: string }>();
const note = (id: string, entry: object, where: string) => {
	if (!recordIds.has(id)) throw new Error(`${where} names an unknown record: ${id}`);
	seen.set(id, { ...seen.get(id), ...entry });
};

for (const folder of readdirSync(review).filter((name) => name.endsWith('-adoption') || name === 'ex25')) {
	const path = join(review, folder, 'trials.json');
	if (!existsSync(path)) continue;
	const trials = read(path) as { records?: TrialRow[]; needs?: TrialRow[]; exercised_in_part?: Record<string, string> };
	for (const row of [...(trials.records ?? []), ...(trials.needs ?? [])]) {
		for (const id of row.ids ?? (row.id ? [row.id] : [])) note(id, { trial: folder }, path);
	}
	for (const id of Object.keys(trials.exercised_in_part ?? {})) note(id, { part: folder }, path);
	const assessed = join(review, folder, 'reconciliation.json');
	if (folder === 'ex25') continue;
	for (const { id, trial } of read(assessed) as { id: string; trial: string }[]) {
		note(id, trial.startsWith('in part') ? { assessed: folder, part: folder } : { assessed: folder }, assessed);
	}
}
const tasks = join(review, '../bench/implementation-accuracy/tasks');
for (const file of readdirSync(tasks)) {
	const { id, record } = read(join(tasks, file)) as { id: string; record: string };
	note(record, { benchmark: id }, file);
}

const statusOf = ({ trial, part, benchmark }: { trial?: string; part?: string; benchmark?: string }) =>
	trial ? 'tried' : benchmark ? 'benchmark task' : part ? 'in part' : 'assessed only';
const rows = registry.patterns.map(({ id, kind, category }) => {
	const entry = seen.get(id);
	if (!entry?.assessed) throw new Error(`no group assessed ${id}`);
	const { trial, part, benchmark } = entry;
	const where = trial ?? benchmark ?? part;
	return { id, kind, group: groupOf.get(category), status: statusOf(entry), ...(where ? { where } : {}) };
});
if (rows.length !== recordIds.size) throw new Error('a record id appears twice');

if (process.argv[2] === 'summary') {
	const count = (key: (row: (typeof rows)[number]) => string) =>
		Object.fromEntries(Object.entries(Object.groupBy(rows, key)).map(([name, list]) => [name, list?.length]));
	console.log(count(({ status }) => status));
	console.log(count(({ group, status }) => `${group}: ${status}`));
	console.log(count(({ kind, status }) => `${kind}: ${status}`));
} else {
	console.log(JSON.stringify(rows, null, '\t'));
}
