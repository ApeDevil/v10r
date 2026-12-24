import { createHash, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

type Author = 'ai' | 'human';
interface Contradiction {
	id: string;
	problem: string;
}
export interface HistoryRecord {
	sheets: { id: string; hash: string; text: string }[];
	proposals: {
		id: string;
		product: string;
		sheetId: string;
		sheetHash: string;
		model: string;
		prompt: string;
		text: string;
		at: string;
	}[];
	revisions: {
		id: string;
		product: string;
		hash: string;
		text: string;
		writtenBy: Author;
		proposalId: string | null;
		at: string;
	}[];
}

export class ContradictoryHistory extends Error {
	constructor(readonly contradictions: Contradiction[]) {
		super(`The history contradicts itself: ${contradictions.map(({ id, problem }) => `${id} ${problem}`).join('; ')}`);
	}
}

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

const SCHEMA = `
create table person (id text primary key, name text not null);
create table sheet_state (sheet_id text not null, hash text not null, text text not null, primary key (sheet_id, hash));
create table sheet (id text primary key, hash text not null, foreign key (id, hash) references sheet_state);
create table proposal (
  id text primary key, product text not null, sheet_id text not null, sheet_hash text not null,
  model text not null, prompt text not null, text text not null,
  asked_by text references person on delete set null, at timestamptz not null default clock_timestamp(),
  foreign key (sheet_id, sheet_hash) references sheet_state);
create table revision (
  product text not null, revision integer not null, hash text not null, text text not null,
  written_by text not null check (written_by in ('ai', 'human')), proposal_id text references proposal,
  published_by text references person on delete set null, at timestamptz not null default clock_timestamp(),
  primary key (product, revision), check ((written_by = 'ai') = (proposal_id is not null)));
create function keep_evidence() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if to_jsonb(new) - tg_argv[0] = to_jsonb(old) - tg_argv[0] and to_jsonb(new) ->> tg_argv[0] is null then return new; end if;
  end if;
  raise exception 'history is append-only';
end $$;
create trigger keep before update or delete on proposal for each row execute function keep_evidence('asked_by');
create trigger keep before update or delete on revision for each row execute function keep_evidence('published_by');
create trigger keep before update or delete on sheet_state for each row execute function keep_evidence('');
create trigger keep_all before truncate on proposal for each statement execute function keep_evidence('');
create trigger keep_all before truncate on revision for each statement execute function keep_evidence('');
create trigger keep_all before truncate on sheet_state for each statement execute function keep_evidence('');
`;

function contradictions({ sheets, proposals, revisions }: HistoryRecord): Contradiction[] {
	const found: Contradiction[] = [];
	const report = (id: string, problem: string) => found.push({ id, problem });
	for (const { id, hash, text } of sheets) if (sha256(text) !== hash) report(id, 'does not match its hash');
	const sheetStates = new Set(sheets.map(({ id, hash }) => JSON.stringify([id, hash])));
	for (const { id, sheetId, sheetHash } of proposals)
		if (!sheetStates.has(JSON.stringify([sheetId, sheetHash]))) report(id, 'names a sheet that is not in the record');
	const byId = new Map(proposals.map((proposal) => [proposal.id, proposal]));
	const last = new Map<string, number>();
	for (const { id, product, hash, text, writtenBy, proposalId, at } of revisions) {
		const time = Date.parse(at);
		if (sha256(text) !== hash) report(id, 'does not match its hash');
		if (time < (last.get(product) ?? Number.NEGATIVE_INFINITY)) report(id, 'is older than the revision before it');
		last.set(product, time);
		const earlier = proposals.filter((entry) => entry.product === product && Date.parse(entry.at) <= time);
		if (writtenBy === 'human') {
			if (proposalId !== null) report(id, 'is by a person and names a proposal');
			if (earlier.some((proposal) => proposal.text === text)) report(id, 'claims a person wrote what a model proposed');
			continue;
		}
		const proposal = proposalId === null ? undefined : byId.get(proposalId);
		if (!proposal) report(id, 'is by a model and names no proposal of this record');
		else if (proposal.product !== product) report(id, 'names a proposal for another product');
		else if (Date.parse(proposal.at) > time) report(id, 'is older than the proposal it comes from');
		else if (proposal.text !== text) report(id, 'is not the text of its proposal');
	}
	return found;
}

async function openHistory() {
	const db = await PGlite.create();
	await db.exec(SCHEMA);
	return {
		async addPerson(name: string) {
			const id = randomUUID();
			await db.query('insert into person values ($1, $2)', [id, name]);
			return id;
		},
		async saveSheet(sheetId: string, text: string) {
			await db.transaction(async (tx) => {
				const hash = sha256(text);
				await tx.query('insert into sheet_state values ($1, $2, $3) on conflict do nothing', [sheetId, hash, text]);
				await tx.query('insert into sheet values ($1, $2) on conflict (id) do update set hash = excluded.hash', [
					sheetId,
					hash,
				]);
			});
		},
		async propose(given: {
			product: string;
			sheetId: string;
			model: string;
			prompt: string;
			text: string;
			personId: string;
		}) {
			const { rows } = await db.query<{ id: string }>(
				`insert into proposal (id, product, sheet_id, sheet_hash, model, prompt, text, asked_by)
				 select $1, $2, id, hash, $4, $5, $6, $7 from sheet where id = $3 returning id`,
				[randomUUID(), given.product, given.sheetId, given.model, given.prompt, given.text, given.personId],
			);
			if (!rows[0]) throw new Error('No such data sheet');
			return rows[0].id;
		},
		async publish(given: { product: string; text: string; personId: string; writtenBy: Author }) {
			return db.transaction(async (tx) => {
				const { rows: proposals } = await tx.query<{ id: string }>(
					'select id from proposal where product = $1 and text = $2 order by at desc limit 1',
					[given.product, given.text],
				);
				const proposalId = proposals[0]?.id ?? null;
				const { rows } = await tx.query<{ revision: number; writtenBy: Author }>(
					`insert into revision (product, revision, hash, text, written_by, proposal_id, published_by)
					 select $1, coalesce(max(revision), 0) + 1, $2, $3, $4, $5, $6 from revision where product = $1
					 returning revision, written_by as "writtenBy"`,
					[given.product, sha256(given.text), given.text, proposalId ? 'ai' : 'human', proposalId, given.personId],
				);
				return rows[0];
			});
		},
		async history(product: string) {
			const { rows } = await db.query<Record<string, unknown>>(
				`select r.revision, r.text, r.hash, r.written_by as "writtenBy", publisher.name as person,
				   case when p.id is not null then json_build_object('proposalId', p.id, 'model', p.model, 'prompt', p.prompt,
				     'askedBy', asker.name, 'sheetId', p.sheet_id, 'sheetText', s.text) end as origin
				 from revision r left join proposal p on p.id = r.proposal_id
				 left join sheet_state s on s.sheet_id = p.sheet_id and s.hash = p.sheet_hash
				 left join person publisher on publisher.id = r.published_by left join person asker on asker.id = p.asked_by
				 where r.product = $1 order by r.revision`,
				[product],
			);
			return rows;
		},
		async erasePerson(personId: string) {
			await db.query('delete from person where id = $1', [personId]);
		},
		async importHistory(record: HistoryRecord) {
			const found = contradictions(record);
			if (found.length > 0) throw new ContradictoryHistory(found);
			await db.transaction(async (tx) => {
				for (const { id, hash, text } of record.sheets) {
					await tx.query('insert into sheet_state values ($1, $2, $3) on conflict do nothing', [id, hash, text]);
					await tx.query('insert into sheet values ($1, $2) on conflict do nothing', [id, hash]);
				}
				for (const p of record.proposals)
					await tx.query(
						`insert into proposal (id, product, sheet_id, sheet_hash, model, prompt, text, at)
						 values ($1, $2, $3, $4, $5, $6, $7, $8)`,
						[p.id, p.product, p.sheetId, p.sheetHash, p.model, p.prompt, p.text, p.at],
					);
				for (const r of record.revisions)
					await tx.query(
						`insert into revision (product, revision, hash, text, written_by, proposal_id, at)
						 select $1, coalesce(max(revision), 0) + 1, $2, $3, $4, $5, $6 from revision where product = $1`,
						[r.product, r.hash, r.text, r.writtenBy, r.proposalId, r.at],
					);
			});
			return record.revisions.length;
		},
		async sql(text: string) {
			return (await db.query<Record<string, unknown>>(text)).rows;
		},
		close: () => db.close(),
	};
}

export { openHistory as open };
