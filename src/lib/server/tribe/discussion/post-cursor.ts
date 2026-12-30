import { type SQL, sql } from 'drizzle-orm';
import { tribePost } from '#lib/server/db/schema/tribe/index.ts';
import { DiscussionRefusedError } from './refusal.ts';

const CURSOR = /^(\d{1,16})-(\w{1,64})$/;

export const createdAtMicros = sql<string>`(extract(epoch from ${tribePost.createdAt}) * 1000000)::bigint::text`;

export function postCursor(post: { createdAtMicros: string; id: string }): string {
	return `${post.createdAtMicros}-${post.id}`;
}

export function olderThanCursor(cursor: string): SQL {
	const [, micros, id] = CURSOR.exec(cursor) ?? [];
	if (!micros) throw new DiscussionRefusedError('invalid_cursor');
	const createdAt = sql`'epoch'::timestamptz + ${micros}::double precision * interval '1 microsecond'`;
	return sql`(${tribePost.createdAt}, ${tribePost.id}) < (${createdAt}, ${id})`;
}
