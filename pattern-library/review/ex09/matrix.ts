import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Closing, GROUPS, JUDGMENTS } from './judgments.ts';

export const BASE = 'cf249e8';

interface Assessment {
	risk: string;
	missing?: string;
	needed?: string;
}
interface Cover {
	invariant: string;
}
interface Registry {
	patterns: { id: string; evidence?: { path: string; covers: Cover[] }[] }[];
}
interface Projection {
	records: Record<string, { invariants: { invariant: string; status: string; inherited?: boolean }[] }>;
}

export interface MatrixRow {
	id: string;
	group: keyof typeof GROUPS;
	/** Status in the registry's evidence at the base revision. */
	status: string;
	outcome: 'proved' | 'asserted' | 'rehearsed' | 'gap';
	/** What holds the claim, or the part of it that is held. */
	proof: string[];
	risk?: string;
	gap?: string;
	closes?: Closing;
}

function atBase<T>(path: string): T {
	return JSON.parse(
		execFileSync('git', ['show', `${BASE}:pattern-library/${path}`], { encoding: 'utf8', maxBuffer: 1 << 28 }),
	) as T;
}

export function deriveMatrix(): MatrixRow[] {
	const { patterns } = atBase<Registry>('registry.json');
	const { records } = atBase<Projection>('evidence/verification-projection.json');
	const assessed = {
		...atBase<Record<string, Assessment>>('evidence/partial-assessment.json'),
		...atBase<Record<string, Assessment>>('evidence/gap-assessment.json'),
	};
	const status = new Map(
		Object.values(records)
			.flatMap(({ invariants }) => invariants)
			.filter(({ inherited }) => !inherited)
			.map((invariant) => [invariant.invariant, invariant.status]),
	);
	const missed = [...status].filter(([id, state]) => {
		return state !== 'verified' && assessed[id]?.risk === 'high' && !JUDGMENTS[id];
	});
	if (missed.length > 0) throw new Error(`not judged: ${missed.map(([id]) => id).join(', ')}`);

	return Object.entries(JUDGMENTS).map(([id, { group, risk, closes, found }]) => {
		const [record, invariant] = id.split('#');
		const cited = (patterns.find((pattern) => pattern.id === record)?.evidence ?? [])
			.filter(({ covers }) => covers.some((cover) => cover.invariant === invariant))
			.map(({ path }) => path);
		const state = status.get(id);
		if (!state) throw new Error(`${id} is not a claim at ${BASE}`);
		if ((state === 'verified') !== (risk === undefined)) throw new Error(`${id} is ${state}, judged otherwise`);
		const proof = [...new Set([...cited, ...(found ? [found.by] : [])])];
		if (state === 'verified') return { id, group, status: state, outcome: 'proved', proof };
		const gap = found ? found.left : assessed[id]?.needed;
		if (!found && !gap) throw new Error(`${id} names no gap`);
		return {
			id,
			group,
			status: state,
			outcome: found?.result ?? 'gap',
			proof,
			risk,
			...(gap ? { gap, closes } : {}),
		};
	});
}

if (import.meta.main) {
	const rows = deriveMatrix();
	const file = join(import.meta.dirname, 'matrix.json');
	writeFileSync(file, JSON.stringify({ base: BASE, groups: GROUPS, rows }));
	execFileSync('bunx', ['biome', 'format', '--write', file]);
	const count = (group: string, outcome: string, whole?: boolean) =>
		rows.filter((row) => row.group === group && row.outcome === outcome && (whole === undefined || whole === !row.gap))
			.length;
	console.log('| Group | Proved before | Closed now | Partly closed now | Rehearsed now | Open |');
	console.log('|---|---|---|---|---|---|');
	for (const group of Object.keys(GROUPS)) {
		const cells = [
			count(group, 'proved'),
			count(group, 'asserted', true),
			count(group, 'asserted', false),
			count(group, 'rehearsed'),
			count(group, 'gap'),
		];
		console.log(`| ${group} | ${cells.join(' | ')} |`);
	}
	const closing = new Map<string, number>();
	for (const { closes } of rows) if (closes) closing.set(closes, (closing.get(closes) ?? 0) + 1);
	console.log(rows.length, Object.fromEntries(closing));
}
