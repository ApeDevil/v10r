/**
 * Rows are matched by the window's tool call ids, never by the message id the client sends:
 * a client action continuation streams into the earlier assistant message while its parts are
 * stored on the new row.
 */
import type { UIMessage } from 'ai';
import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { conversation, message } from '#lib/server/db/schema/ai/conversation.ts';
import { serverToolCallIds } from './recorded-tool-results';

/**
 * A real window holds at most five assistant messages of `DESK_MUTATE_MAX_STEPS` steps each;
 * ids past this come only from a client that wrote them and stay unrecorded.
 */
export const RECORDED_LOOKUP_LIMIT = 256;

const STORED_ROW_LIMIT = 500;

export async function readRecordedToolRows(
	conversationId: string,
	userId: string,
	history: readonly UIMessage[],
): Promise<{ parts: unknown[] }[] | null> {
	const callIds = serverToolCallIds(history).slice(-RECORDED_LOOKUP_LIMIT);
	const holdsWindowCall =
		callIds.length === 0
			? sql`false`
			: sql`${message.parts} @> any(array[${sql.join(
					callIds.map((toolCallId) => sql`${JSON.stringify([{ toolCallId }])}::jsonb`),
					sql`, `,
				)}])`;
	const rows = await db
		.select({ parts: message.parts })
		.from(conversation)
		.leftJoin(message, and(eq(message.conversationId, conversation.id), holdsWindowCall))
		.where(and(eq(conversation.id, conversationId), eq(conversation.userId, userId)))
		.orderBy(asc(message.createdAt))
		.limit(STORED_ROW_LIMIT);
	if (rows.length === 0) return null;
	return rows.flatMap((row) => (row.parts ? [{ parts: row.parts }] : []));
}
