import { date, index, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { member } from '../people/schema.js';

export const workSchema = pgSchema('work');

export const taskState = workSchema.enum('task_state', ['open', 'doing', 'done']);

export const project = workSchema.table('project', {
	id: uuid('id').primaryKey().defaultRandom(),
	ownerId: uuid('owner_id')
		.notNull()
		.references(() => member.id),
	title: text('title').notNull(),
});

export const task = workSchema.table(
	'task',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => project.id),
		title: text('title').notNull(),
		state: taskState('state').notNull().default('open'),
		dueOn: date('due_on'),
		createdAt: timestamp('created_at', { withTimezone: true, precision: 3, mode: 'string' }).notNull().defaultNow(),
	},
	(table) => [
		index('task_project_newest').on(table.projectId, table.createdAt.desc().nullsFirst(), table.id.desc().nullsFirst()),
	],
);
