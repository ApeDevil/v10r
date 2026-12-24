import type { Database } from '../database.js';
import { member } from './schema.js';

export async function insertMember(db: Database, input: Pick<typeof member.$inferInsert, 'name' | 'email'>) {
	const [row] = await db.insert(member).values(input).returning();
	return row;
}
