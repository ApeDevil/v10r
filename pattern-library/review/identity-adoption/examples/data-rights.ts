import type { PGlite } from '@electric-sql/pglite';

interface Files {
	delete(key: string): Promise<void>;
}

const DAY_MS = 86_400_000;

export const schedule = [
	{ table: 'login', days: 90 },
	{ table: 'page_view', days: 30 },
	{ table: 'invoice', days: 3653 },
];
const ageColumn: Record<string, string> = { login: 'at', page_view: 'at', invoice: 'issued_at' };

const parts = {
	account: { table: 'person', sql: 'select id, email, created_at as "createdAt" from person where id = $1' },
	notes: { table: 'note', sql: 'select id, text from note where person_id = $1 order by id' },
	uploads: { table: 'upload', sql: 'select key, name from upload where person_id = $1 order by key' },
	comments: { table: 'comment', sql: 'select id, text from comment where author_id = $1 order by id' },
	logins: { table: 'login', sql: 'select ip, at from login where person_id = $1 order by at desc' },
	invoices: {
		table: 'invoice',
		sql: 'select id, amount_cents as "amountCents", issued_at as "issuedAt" from invoice where person_id = $1 order by id',
	},
};
type Part = keyof typeof parts;

const endsWithErasure = ['person', 'note', 'upload', 'comment', 'login'];

function partOfAddress(ip: string): string {
	return ip.includes(':')
		? `${ip.split(':').slice(0, 2).join(':')}:xxxx:xxxx:xxxx:xxxx:xxxx:xxxx`
		: `${ip.split('.').slice(0, 2).join('.')}.xxx.xxx`;
}

class FileLeft extends Error {}

async function openDataRights({ db, files, now }: { db: PGlite; files: Files; now: () => number }) {
	async function read(part: Part, personId: string) {
		try {
			const { rows } = await db.query<Record<string, unknown>>(parts[part].sql, [personId]);
			if (part === 'account') return { available: true as const, data: rows[0] };
			const data = part === 'logins' ? rows.map((row) => ({ ...row, ip: partOfAddress(String(row.ip)) })) : rows;
			return { available: true as const, data };
		} catch {
			return { available: false as const };
		}
	}

	async function eraseOnce(personId: string): Promise<void> {
		const { rows } = await db.query<{ key: string }>('select key from upload where person_id = $1', [personId]);
		for (const { key } of rows) {
			await files.delete(key);
			await db.query('delete from upload where key = $1', [key]);
		}
		await db.transaction(async (tx) => {
			await tx.query('select 1 from person where id = $1 for update', [personId]);
			const left = await tx.query('select 1 from upload where person_id = $1 limit 1', [personId]);
			if (left.rows.length > 0) throw new FileLeft();
			await tx.query('update invoice set person_id = null where person_id = $1', [personId]);
			await tx.query('delete from comment where author_id = $1', [personId]);
			await tx.query('delete from person where id = $1', [personId]);
		});
	}

	return {
		async report(personId: string) {
			const names = Object.keys(parts) as Part[];
			const entries = await Promise.all(names.map(async (part) => [part, await read(part, personId)] as const));
			const report = Object.fromEntries(entries);
			return report.account.available && !report.account.data ? null : report;
		},
		async erase(personId: string) {
			try {
				await eraseOnce(personId);
				return { status: 'done' as const };
			} catch {
				return { status: 'incomplete' as const };
			}
		},
		async purge() {
			const deleted: Record<string, number> = {};
			for (const { table, days } of schedule) {
				const { affectedRows } = await db.query(`delete from ${table} where ${ageColumn[table]} < $1`, [
					new Date(now() - days * DAY_MS),
				]);
				deleted[table] = affectedRows ?? 0;
			}
			return deleted;
		},
		async uncovered() {
			const settled = new Set([...endsWithErasure, ...schedule.map(({ table }) => table)]);
			const reported = new Set(Object.values(parts).map(({ table }) => table));
			const { rows } = await db.query<{ name: string; personal: boolean }>(`
				select c.relname as name, exists (
					select 1 from pg_constraint k where k.conrelid = c.oid and k.contype = 'f' and k.confrelid = 'person'::regclass
				) as personal
				from pg_class c join pg_namespace n on n.oid = c.relnamespace
				where c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema') order by 1`);
			return rows
				.filter(({ name, personal }) => !settled.has(name) || (personal && !reported.has(name)))
				.map(({ name }) => name);
		},
	};
}

export { openDataRights as open };
