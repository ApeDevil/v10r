import { sql } from 'drizzle-orm';
import { pgSchema, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const peopleSchema = pgSchema('people');

export const member = peopleSchema.table(
	'member',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: text('name').notNull(),
		email: text('email').notNull(),
	},
	(table) => [uniqueIndex('member_email_unique').on(sql`lower(${table.email})`)],
);
