import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';

interface Services {
	embed(texts: string[]): Promise<number[][]>;
	model(request: { system: string; prompt: string }): Promise<string>;
}
interface Hit {
	source: string;
	title: string;
	heading: string;
	text: string;
}
interface Section {
	heading: string;
	body: string;
}

const CHUNK_CHARACTERS = 1200;
const EMBED_CHARACTERS = 2000;
const TEXTS_PER_CALL = 16;
const RANK_OFFSET = 60;

export function sectionsOf(markdown: string, title: string): Section[] {
	const sections: Section[] = [{ heading: title, body: '' }];
	let fence: string | null = null;
	for (const line of markdown.split('\n')) {
		const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
		if (marker && (!fence || (marker[0] === fence[0] && marker.length >= fence.length))) fence = fence ? null : marker;
		const heading = fence ? null : /^ {0,3}#{1,6}\s+(.+?)\s*#*$/.exec(line)?.[1];
		if (heading) sections.push({ heading, body: '' });
		else sections[sections.length - 1].body += `${line}\n`;
	}
	return sections;
}

export function chunksOf(markdown: string, title: string): { heading: string; text: string }[] {
	return sectionsOf(markdown, title).flatMap(({ heading, body }) => {
		const pieces = body
			.trim()
			.match(new RegExp(`[\\s\\S]{1,${CHUNK_CHARACTERS}}(?=\\s|$)|[\\s\\S]{1,${CHUNK_CHARACTERS}}`, 'g'));
		return (pieces ?? []).map((text) => ({ heading, text: text.trim() })).filter(({ text }) => text !== '');
	});
}

async function openKnowledgeBase({ embed, model }: Services) {
	const db = new PGlite({ extensions: { vector } });
	await db.exec(`
		create extension vector;
		create table document (
			id bigserial primary key, user_id text not null, source text not null, title text not null,
			hash text not null, headings text[] not null, unique (user_id, source)
		);
		create table chunk (
			id bigserial primary key, document_id bigint not null references document on delete cascade, heading text not null,
			text text not null, embedding vector(64) not null,
			words tsvector generated always as (to_tsvector('simple', heading || ' ' || text)) stored
		);
		create index on chunk using gin (words)`);

	async function embedAll(texts: string[]): Promise<number[][]> {
		const vectors: number[][] = [];
		for (let at = 0; at < texts.length; at += TEXTS_PER_CALL)
			vectors.push(...(await embed(texts.slice(at, at + TEXTS_PER_CALL))));
		return vectors;
	}

	async function lane(
		userId: string,
		order: string,
		parameter: string,
		where = 'true',
	): Promise<(Hit & { id: string })[]> {
		const { rows } = await db.query<Hit & { id: string }>(
			`select c.id::text, d.source, d.title, c.heading, c.text from chunk c join document d on d.id = c.document_id
			 where d.user_id = $1 and ${where} order by ${order}, c.id limit 40`,
			[userId, parameter],
		);
		return rows;
	}

	async function search(userId: string, question: string, limit: number): Promise<Hit[]> {
		const words = [...new Set(question.toLowerCase().match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu) ?? [])];
		const query = words.map((word) => `'${word}'`).join(' | ');
		const lanes = await Promise.all([
			embed([question.slice(0, EMBED_CHARACTERS)]).then(
				([found]) => lane(userId, 'c.embedding <=> $2::vector', JSON.stringify(found)),
				() => [],
			),
			query ? lane(userId, 'ts_rank(c.words, to_tsquery($2)) desc', query, `c.words @@ to_tsquery('simple', $2)`) : [],
		]);
		const ranked = new Map<string, { hit: Hit; score: number }>();
		for (const [at, hits] of lanes.entries())
			for (const [rank, { id, ...hit }] of hits.entries()) {
				const entry = ranked.get(id) ?? { hit, score: 0 };
				entry.score += (at === 1 ? 1.5 : 1) / (RANK_OFFSET + rank);
				ranked.set(id, entry);
			}
		return [...ranked.values()]
			.sort((one, other) => other.score - one.score)
			.slice(0, limit)
			.map(({ hit }) => hit);
	}

	async function map(userId: string): Promise<string> {
		const { rows } = await db.query<{ source: string; title: string; headings: string[] }>(
			'select source, title, headings from document where user_id = $1 order by source',
			[userId],
		);
		return rows.map(({ source, title, headings }) => `[${source}] ${title}: ${headings.join('; ')}`).join('\n');
	}

	return {
		search,
		map,
		async ingest({
			userId,
			source,
			title,
			markdown,
		}: {
			userId: string;
			source: string;
			title: string;
			markdown: string;
		}) {
			const hash = createHash('sha256')
				.update(JSON.stringify([title, markdown]))
				.digest('hex');
			const same = await db.query('select 1 from document where user_id = $1 and source = $2 and hash = $3', [
				userId,
				source,
				hash,
			]);
			if (same.rows.length > 0) return { skipped: true };
			const chunks = chunksOf(markdown, title);
			const vectors = await embedAll(
				chunks.map(({ heading, text }) => `${title} > ${heading}\n${text}`.slice(0, EMBED_CHARACTERS)),
			);
			await db.transaction(async (tx) => {
				const { rows } = await tx.query<{ id: string }>(
					`insert into document (user_id, source, title, hash, headings) values ($1, $2, $3, $4, $5)
					 on conflict (user_id, source) do update set title = $3, hash = $4, headings = $5 returning id::text`,
					[
						userId,
						source,
						title,
						hash,
						sectionsOf(markdown, title)
							.slice(1)
							.map(({ heading }) => heading),
					],
				);
				await tx.query('delete from chunk where document_id = $1', [rows[0].id]);
				for (const [at, { heading, text }] of chunks.entries())
					await tx.query('insert into chunk (document_id, heading, text, embedding) values ($1, $2, $3, $4)', [
						rows[0].id,
						heading,
						text,
						JSON.stringify(vectors[at]),
					]);
			});
			return { skipped: false };
		},
		async ask(userId: string, question: string) {
			const hits = await search(userId, question, 6);
			const passages = hits.map(({ source, heading, text }) => `[${source}] ${heading}\n${text}`).join('\n\n');
			const text = await model({
				system: `Answer from the passages only and name each source you use in square brackets, such as [handbook/leave.md]. Say so when they hold no answer.\n\nAll documents:\n${await map(userId)}`,
				prompt: `Passages:\n${passages}\n\nQuestion: ${question}`,
			});
			const included = [...new Set(hits.map(({ source }) => source))];
			return { text, included, cited: included.filter((source) => text.includes(`[${source}]`)) };
		},
		async remove(userId: string, source: string) {
			const { rows } = await db.query('delete from document where user_id = $1 and source = $2 returning id', [
				userId,
				source,
			]);
			return rows.length > 0;
		},
		sql: async (statement: string) => (await db.query(statement)).rows,
		close: () => db.close(),
	};
}

export { openKnowledgeBase as open };
