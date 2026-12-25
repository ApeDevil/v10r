import { execFileSync } from 'node:child_process';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const ROOT = resolve(import.meta.dirname, '../../..');
const REGISTRY = 'pattern-library/registry.json';
const RESULT = 'pattern-library/review/engineering-extremes/reconciliation.json';

export type CardRecord = { id: string } & Record<string, unknown>;
export interface AdoptionRow {
	id: string;
	reviewed: string;
	trial: string;
}
export interface ReconciledRow {
	id: string;
	review: string;
	adoption: string;
	reading: string;
	trial: string;
	corrected: string[];
}

export function reconcile(
	before: CardRecord[],
	after: CardRecord[],
	review: { id: string; state: string }[],
	adoptions: Record<string, AdoptionRow[]>,
): ReconciledRow[] {
	const old = new Map(before.map((record) => [record.id, record]));
	const states = new Map(review.map(({ id, state }) => [id, state]));
	const read = new Map(
		Object.entries(adoptions).flatMap(([adoption, rows]) => rows.map((row) => [row.id, { ...row, adoption }] as const)),
	);
	return after.map((record) => {
		const state = states.get(record.id);
		const row = read.get(record.id);
		if (!state || !row) throw new Error(`${record.id}: ${state ? 'no adoption row' : 'not in the review ledger'}`);
		const was = old.get(record.id);
		const fields = [...new Set([...Object.keys(was ?? {}), ...Object.keys(record)])].sort();
		return {
			id: record.id,
			review: state,
			adoption: row.adoption,
			reading: row.reviewed,
			trial: row.trial,
			corrected: fields.filter((field) => !isDeepStrictEqual(was?.[field], record[field])),
		};
	});
}

export function readReviews() {
	const read = (path: string) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
	const files = globSync('pattern-library/review/*-adoption/reconciliation.json', { cwd: ROOT }).sort();
	const adoptions: Record<string, AdoptionRow[]> = Object.fromEntries(
		files.map((path) => {
			const content = read(path);
			return [basename(dirname(path)), Array.isArray(content) ? content : content.records];
		}),
	);
	return { review: read('pattern-library/review/ledger.json').records, adoptions };
}

if (import.meta.main) {
	const [base] = process.argv.slice(2);
	if (!base) throw new Error('usage: bun run pattern-library/review/engineering-extremes/reconcile.ts <base revision>');
	const registryAt = execFileSync('git', ['show', `${base}:${REGISTRY}`], {
		cwd: ROOT,
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
	});
	const { review, adoptions } = readReviews();
	const records = reconcile(
		JSON.parse(registryAt).patterns,
		JSON.parse(readFileSync(join(ROOT, REGISTRY), 'utf8')).patterns,
		review,
		adoptions,
	);
	writeFileSync(join(ROOT, RESULT), `${JSON.stringify({ base, records }, null, '\t')}\n`);
	execFileSync('bunx', ['biome', 'format', '--write', RESULT], { cwd: ROOT, stdio: 'ignore' });
	console.log(
		`${records.length} records: ${records.filter(({ corrected }) => corrected.length).length} corrected, ` +
			`${records.filter(({ corrected }) => !corrected.length).length} unchanged`,
	);
}
