import { tribePost } from '#lib/server/db/schema/tribe/index.ts';
import type { PublicTribePost } from '#lib/tribe/discussion.ts';

export const postColumns = {
	id: tribePost.id,
	authorId: tribePost.authorId,
	body: tribePost.body,
	status: tribePost.status,
	createdAt: tribePost.createdAt,
	editedAt: tribePost.editedAt,
};

type PostRow = Pick<typeof tribePost.$inferSelect, keyof typeof postColumns> & { authorName: string };

export function toPublicPost(row: PostRow, viewerId: string | undefined): PublicTribePost {
	const isOwn = row.authorId === viewerId;
	return {
		id: row.id,
		authorName: row.authorName,
		isOwn,
		body: isOwn || row.status === 'visible' ? row.body : null,
		status: row.status,
		createdAt: row.createdAt.toISOString(),
		editedAt: row.editedAt?.toISOString() ?? null,
	};
}
