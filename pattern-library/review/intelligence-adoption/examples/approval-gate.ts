import { PGlite, type Transaction } from '@electric-sql/pglite';
import { object, runTurn } from './chat-model.js';

type Step = { action: 'change' | 'delete'; noteId: string; before: string; after: string | null };
type Decision = 'done' | 'conflict' | 'refused';
interface NoteRow {
	title: string;
	text: string | null;
	version: string;
}

const text = { type: 'string' };
const TOOLS = [
	{ name: 'read_note', description: 'The text of a note', parameters: object({ noteId: text }) },
	{
		name: 'change_note',
		description: 'Suggest a new text; a person decides',
		parameters: object({ noteId: text, text }),
	},
	{ name: 'delete_note', description: 'Suggest a deletion; a person decides', parameters: object({ noteId: text }) },
];

async function openSharedNotes({ baseUrl, approvalSeconds }: { baseUrl: string; approvalSeconds: number }) {
	const db = new PGlite();
	await db.exec(`
		create table note (
			id uuid primary key default gen_random_uuid(), title text not null, text text, version uuid not null default gen_random_uuid()
		);
		create table proposal (
			id uuid primary key default gen_random_uuid(), user_id text not null, steps jsonb not null, seen jsonb not null,
			state text not null default 'open' check (state in ('open', 'done', 'conflict', 'rejected', 'undone')),
			decided_by text, decided_at timestamptz, expires_at timestamptz not null, left_behind jsonb
		)`);

	const find = async (id: string, on: PGlite | Transaction = db) =>
		(await on.query<NoteRow>('select title, text, version from note where id::text = $1', [id])).rows[0] ?? null;

	async function write(on: Transaction, id: string, value: string | null, expected: string): Promise<string | null> {
		const { rows } = await on.query<{ version: string }>(
			'update note set text = $2, version = gen_random_uuid() where id = $1 and version = $3 returning version',
			[id, value, expected],
		);
		return rows[0]?.version ?? null;
	}

	return {
		async addNote(_userId: string, note: { title: string; text: string }): Promise<string> {
			const { rows } = await db.query<{ id: string }>('insert into note (title, text) values ($1, $2) returning id', [
				note.title,
				note.text,
			]);
			return rows[0].id;
		},
		async editNote(_userId: string, noteId: string, value: string) {
			await db.query(
				'update note set text = $2, version = gen_random_uuid() where id::text = $1 and text is not null',
				[noteId, value],
			);
		},
		async note(noteId: string) {
			const row = await find(noteId);
			return row?.text == null ? null : { title: row.title, text: row.text };
		},
		async ask(userId: string, request: string) {
			const steps: Step[] = [];
			const seen: Record<string, string> = {};
			const planned = new Map<string, string | null>();
			const answer = await runTurn({
				baseUrl,
				messages: [
					{
						role: 'system',
						content: 'You help with shared notes. Changes are suggestions until a person approves them.',
					},
					{ role: 'user', content: request },
				],
				tools: TOOLS,
				maxRequests: 6,
				execute: async (name, input) => {
					const noteId = input?.noteId;
					const row = typeof noteId === 'string' ? await find(noteId) : null;
					if (typeof noteId !== 'string' || !row) return 'There is no such note.';
					const before = planned.has(noteId) ? (planned.get(noteId) ?? null) : row.text;
					if (before === null) return 'There is no such note.';
					if (name === 'read_note') return JSON.stringify({ title: row.title, text: before });
					const after = name === 'delete_note' ? null : input?.text;
					if ((name !== 'delete_note' && name !== 'change_note') || after === undefined)
						return 'The input does not fit.';
					if (after !== null && typeof after !== 'string') return 'The input does not fit.';
					if (seen[noteId] && seen[noteId] !== row.version) return 'Someone is editing this note.';
					seen[noteId] = row.version;
					planned.set(noteId, after);
					steps.push({ action: after === null ? 'delete' : 'change', noteId, before, after });
					return 'Noted as a suggestion. Nothing has happened yet.';
				},
			});
			if (steps.length === 0) return { text: answer, proposal: null };
			const { rows } = await db.query<{ id: string }>(
				`insert into proposal (user_id, steps, seen, expires_at)
				 values ($1, $2, $3, clock_timestamp() + $4 * interval '1 second') returning id`,
				[userId, JSON.stringify(steps), JSON.stringify(seen), approvalSeconds],
			);
			return { text: answer, proposal: { id: rows[0].id, steps } };
		},
		approve(userId: string, proposalId: string): Promise<{ status: Decision }> {
			return db.transaction(async (tx) => {
				const { rows } = await tx.query<{ steps: Step[]; seen: Record<string, string> }>(
					`update proposal set state = 'done', decided_by = $2, decided_at = clock_timestamp()
					 where id::text = $1 and user_id = $2 and state = 'open' and expires_at > clock_timestamp() returning steps, seen`,
					[proposalId, userId],
				);
				if (!rows[0]) return { status: 'refused' };
				const { steps, seen } = rows[0];
				await tx.exec('savepoint before_steps');
				const left: Record<string, string> = { ...seen };
				for (const { noteId, after } of steps) {
					const version = await write(tx, noteId, after, left[noteId]);
					if (!version) {
						await tx.exec('rollback to savepoint before_steps');
						await tx.query("update proposal set state = 'conflict' where id = $1", [proposalId]);
						return { status: 'conflict' };
					}
					left[noteId] = version;
				}
				await tx.query('update proposal set left_behind = $2 where id = $1', [proposalId, JSON.stringify(left)]);
				return { status: 'done' };
			});
		},
		async reject(userId: string, proposalId: string): Promise<{ status: Decision }> {
			const { rows } = await db.query(
				`update proposal set state = 'rejected', decided_by = $2, decided_at = clock_timestamp()
				 where id::text = $1 and user_id = $2 and state = 'open' returning id`,
				[proposalId, userId],
			);
			return { status: rows[0] ? 'done' : 'refused' };
		},
		undo(userId: string, proposalId: string): Promise<{ status: Decision; conflicts: string[] }> {
			return db.transaction(async (tx) => {
				const { rows } = await tx.query<{ steps: Step[]; left_behind: Record<string, string> }>(
					`update proposal set state = 'undone' where id::text = $1 and user_id = $2 and state = 'done' returning steps, left_behind`,
					[proposalId, userId],
				);
				if (!rows[0]) return { status: 'refused', conflicts: [] };
				const conflicts: string[] = [];
				for (const [noteId, version] of Object.entries(rows[0].left_behind)) {
					const first = rows[0].steps.find((step) => step.noteId === noteId);
					if (first && !(await write(tx, noteId, first.before, version))) conflicts.push(noteId);
				}
				return { status: 'done', conflicts };
			});
		},
		async proposal(id: string) {
			const { rows } = await db.query<{ state: string; decided_by: string | null; decided_at: Date | null }>(
				'select state, decided_by, decided_at from proposal where id::text = $1',
				[id],
			);
			return rows[0] && { state: rows[0].state, decidedBy: rows[0].decided_by, decidedAt: rows[0].decided_at };
		},
		sql: async (statement: string) => (await db.query(statement)).rows,
		close: () => db.close(),
	};
}

export { openSharedNotes as open };
