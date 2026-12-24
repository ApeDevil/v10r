import { and, eq, inArray } from 'drizzle-orm';
import type { Database } from '../database.js';
import type { TaskState } from './queries.js';
import { project, task } from './schema.js';

export async function insertProject(db: Database, input: Pick<typeof project.$inferInsert, 'ownerId' | 'title'>) {
	const [row] = await db.insert(project).values(input).returning();
	return row;
}

export async function insertTask(
	db: Database,
	input: Pick<typeof task.$inferInsert, 'projectId' | 'title' | 'state' | 'dueOn'>,
) {
	const [row] = await db.insert(task).values(input).returning();
	return row;
}

export async function setTaskState(db: Database, ownerId: string, taskId: string, state: TaskState) {
	const owned = db.select({ id: project.id }).from(project).where(eq(project.ownerId, ownerId));
	const [row] = await db
		.update(task)
		.set({ state })
		.where(and(eq(task.id, taskId), inArray(task.projectId, owned)))
		.returning();
	return row ?? null;
}
