import { and, desc, eq, getTableColumns, sql } from 'drizzle-orm';
import type { Database } from '../database.js';
import { project, task } from './schema.js';

export type TaskState = (typeof task.$inferSelect)['state'];
export type Task = Awaited<ReturnType<typeof listTasks>>['items'][number];

export async function listTasks(
	db: Database,
	ownerId: string,
	{ state, limit, after }: { state?: TaskState; limit: number; after?: string },
) {
	const [instant, id] = after?.split('~') ?? [];
	const rows = await db
		.select({ ...getTableColumns(task), projectTitle: project.title })
		.from(task)
		.innerJoin(project, eq(project.id, task.projectId))
		.where(
			and(
				eq(project.ownerId, ownerId),
				state ? eq(task.state, state) : undefined,
				after ? sql`(${task.createdAt}, ${task.id}) < (${instant}::timestamptz, ${id}::uuid)` : undefined,
			),
		)
		.orderBy(desc(task.createdAt), desc(task.id))
		.limit(limit + 1);
	const items = rows.slice(0, limit);
	const last = items.at(-1);
	return { items, next: rows.length > limit && last ? `${last.createdAt}~${last.id}` : null };
}

export function taskCountsByProject(db: Database, ownerId: string) {
	const inState = (state: TaskState) => sql<number>`(count(*) filter (where ${task.state} = ${state}))::int`;
	return db
		.select({
			id: project.id,
			title: project.title,
			open: inState('open'),
			doing: inState('doing'),
			done: inState('done'),
		})
		.from(project)
		.leftJoin(task, eq(task.projectId, project.id))
		.where(eq(project.ownerId, ownerId))
		.groupBy(project.id)
		.orderBy(project.title);
}
