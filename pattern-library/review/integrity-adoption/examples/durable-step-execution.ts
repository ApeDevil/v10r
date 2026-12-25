import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

type Query = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
export type RunStep =
	| { name: string; kind: 'database'; run(given: { query: Query; input: unknown }): Promise<unknown> }
	| { name: string; kind: 'external'; run(given: { key: string; input: unknown }): Promise<unknown> };
export interface RunnerOptions {
	steps: RunStep[];
	leaseMs: number;
	maxAttempts: number;
}

const SCHEMA = `
create table run (
  id text primary key, order_key text not null unique, input jsonb not null,
  status text not null default 'waiting' check (status in ('waiting', 'running', 'done', 'dead')),
  attempts integer not null default 0, seen_at timestamptz, created bigint generated always as identity);
create table receipt (
  run_id text not null references run, position integer not null, name text not null, result jsonb not null,
  primary key (run_id, position));
`;

class LostRun extends Error {}

async function openRunner({ steps, leaseMs, maxAttempts }: RunnerOptions) {
	const db = await PGlite.create();
	await db.exec(SCHEMA);
	const expired = `seen_at < clock_timestamp() - ${Number(leaseMs)} * interval '1 millisecond'`;

	async function claim() {
		await db.query(`update run set status = 'dead' where status = 'running' and attempts >= $1 and ${expired}`, [
			maxAttempts,
		]);
		const { rows } = await db.query<{ id: string; attempts: number; input: unknown }>(
			`update run set status = 'running', attempts = attempts + 1, seen_at = clock_timestamp()
			 where id = (select id from run where status = 'waiting' or (status = 'running' and ${expired})
			   order by created limit 1 for update skip locked)
			 returning id, attempts, input`,
		);
		return rows[0];
	}

	async function carryOn({ id, attempts, input }: { id: string; attempts: number; input: unknown }) {
		const stillMine = async (query: Query) => {
			const rows = await query(
				`update run set seen_at = clock_timestamp() where id = $1 and attempts = $2 and status = 'running'
				 and not ${expired} returning id`,
				[id, attempts],
			);
			if (rows.length === 0) throw new LostRun();
		};
		const inTransaction = <T>(work: (query: Query) => Promise<T>) =>
			db.transaction((tx) =>
				work(async (text, params) => (await tx.query<Record<string, unknown>>(text, params)).rows),
			);
		const finished = await db.query<{ position: number }>('select position from receipt where run_id = $1', [id]);
		const done = new Set(finished.rows.map(({ position }) => position));
		for (const [position, step] of steps.entries()) {
			if (done.has(position)) continue;
			const receipt = async (query: Query, result: unknown) => {
				await query('insert into receipt values ($1, $2, $3, $4)', [
					id,
					position,
					step.name,
					JSON.stringify(result ?? null),
				]);
				if (position === steps.length - 1) await query("update run set status = 'done' where id = $1", [id]);
			};
			if (step.kind === 'database') {
				await inTransaction(async (query) => {
					await stillMine(query);
					await receipt(query, await step.run({ query, input }));
				});
				continue;
			}
			await inTransaction(stillMine);
			const result = await step.run({ key: `${id}:${position}`, input });
			await inTransaction(async (query) => {
				await stillMine(query);
				await receipt(query, result);
			});
		}
	}

	return {
		async enqueue(orderKey: string, input: unknown) {
			await db.query('insert into run (id, order_key, input) values ($1, $2, $3) on conflict do nothing', [
				randomUUID(),
				orderKey,
				JSON.stringify(input ?? null),
			]);
			const { rows } = await db.query<{ id: string }>('select id from run where order_key = $1', [orderKey]);
			return rows[0].id;
		},
		async work() {
			const run = await claim();
			if (!run) return null;
			let next = 'done';
			try {
				await carryOn(run);
			} catch (error) {
				next = error instanceof LostRun ? 'running' : run.attempts >= maxAttempts ? 'dead' : 'waiting';
			}
			await db.query(`update run set status = $3 where id = $1 and attempts = $2 and status = 'running'`, [
				run.id,
				run.attempts,
				next,
			]);
			const { rows } = await db.query<{ status: string }>('select status from run where id = $1', [run.id]);
			return { id: run.id, status: rows[0].status };
		},
		async status(id: string) {
			const { rows } = await db.query<{ status: string; attempts: number }>(
				'select status, attempts from run where id = $1',
				[id],
			);
			if (!rows[0]) throw new Error('No such run');
			const receipts = await db.query<{ name: string; result: unknown }>(
				'select name, result from receipt where run_id = $1 order by position',
				[id],
			);
			return { ...rows[0], results: receipts.rows };
		},
		async sql(text: string) {
			return (await db.query<Record<string, unknown>>(text)).rows;
		},
		close: () => db.close(),
	};
}

export { openRunner as open };
