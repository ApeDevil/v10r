import { PGlite } from '@electric-sql/pglite';

export interface MirrorNode {
	id: string;
	ownerId: string;
	text: string;
}

export interface Mirror {
	put(node: MirrorNode): Promise<void>;
	remove(id: string): Promise<void>;
	find(id: string): Promise<MirrorNode | null>;
	ids(): Promise<string[]>;
	search(word: string): Promise<string[]>;
}

const TABLES = `
	create table note (
		id text primary key,
		owner_id text not null,
		body text not null,
		removed_at timestamptz,
		mirror_owed boolean not null default true,
		mirror_generation integer not null default 1
	);
	create index note_owed on note (id) where mirror_owed;
`;

interface Obligation {
	id: string;
	owner_id: string;
	body: string;
	removed: boolean;
	mirror_generation: number;
}

async function openNotes(mirror: Mirror) {
	const db = await PGlite.create();
	await db.exec(TABLES);

	const owed = async () =>
		(
			await db.query<Obligation>(
				'select id, owner_id, body, removed_at is not null as removed, mirror_generation from note where mirror_owed order by id',
			)
		).rows;

	async function pay({ id, owner_id: ownerId, body: text, removed, mirror_generation }: Obligation): Promise<void> {
		try {
			if (removed) await mirror.remove(id);
			else await mirror.put({ id, ownerId, text });
			const found = await mirror.find(id);
			const settled = removed ? found === null : found?.text === text && found.ownerId === ownerId;
			if (!settled) return;
		} catch {
			return;
		}
		const closed = await db.query(
			'update note set mirror_owed = false where id = $1 and mirror_generation = $2 returning id',
			[id, mirror_generation],
		);
		if (closed.rows.length === 0) await reopen(id);
	}

	const reopen = (id: string) =>
		db.query('update note set mirror_owed = true, mirror_generation = mirror_generation + 1 where id = $1', [id]);

	return {
		async add({ ownerId, text }: { ownerId: string; text: string }) {
			const id = crypto.randomUUID();
			await db.query('insert into note (id, owner_id, body) values ($1, $2, $3)', [id, ownerId, text]);
			return id;
		},
		async remove(ownerId: string, id: string) {
			const { rows } = await db.query(
				`update note set removed_at = now(), mirror_owed = true, mirror_generation = mirror_generation + 1
				where id = $1 and owner_id = $2 and removed_at is null returning id`,
				[id, ownerId],
			);
			return rows.length > 0;
		},
		async search(ownerId: string, word: string) {
			const { rows } = await db.query<{ id: string; text: string }>(
				'select id, body as text from note where id = any($1) and owner_id = $2 and removed_at is null order by id',
				[await mirror.search(word), ownerId],
			);
			return rows;
		},
		async settle() {
			for (const obligation of await owed()) await pay(obligation);
			return (await owed()).length;
		},
		async reconcile() {
			const held: unknown = await mirror.ids();
			if (!Array.isArray(held) || !held.every((id) => typeof id === 'string' && id !== ''))
				throw new Error('The mirror did not give a usable inventory');
			const { rows } = await db.query<{ id: string; removed: boolean; mirror_owed: boolean }>(
				'select id, removed_at is not null as removed, mirror_owed from note',
			);
			const notes = new Map(rows.map((row) => [row.id, row]));
			const inMirror = new Set<string>(held);
			const orphans = [...inMirror].filter((id) => notes.get(id)?.removed !== false);
			const missing = rows.filter(({ id, removed, mirror_owed }) => !removed && !mirror_owed && !inMirror.has(id));
			for (const { id } of missing)
				if (await mirror.find(id)) throw new Error('The mirror left a note it holds out of its inventory');
			let removed = 0;
			for (const id of orphans) {
				await mirror.remove(id);
				if ((await mirror.find(id)) === null) removed++;
			}
			for (const { id } of missing) await reopen(id);
			for (const obligation of await owed()) if (missing.some(({ id }) => id === obligation.id)) await pay(obligation);
			return { removed, added: missing.length };
		},
		sql: async (text: string) => (await db.query<Record<string, unknown>>(text)).rows,
		close: () => db.close(),
	};
}

export type Notes = Awaited<ReturnType<typeof openNotes>>;

export { openNotes as open };
