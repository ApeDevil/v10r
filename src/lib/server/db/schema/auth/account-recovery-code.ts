import { index, text, timestamp } from 'drizzle-orm/pg-core';
import { authSchema, user } from './_better-auth';

export const accountRecoveryCode = authSchema.table(
	'account_recovery_code',
	{
		codeDigest: text('code_digest').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [index('auth_account_recovery_code_user_idx').on(table.userId)],
);
