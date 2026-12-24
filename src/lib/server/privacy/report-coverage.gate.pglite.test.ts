/**
 * What the personal data report leaves out, said out loud. Every table that belongs to a user is
 * either read by `collectUserData` or listed here: `covered` when another section already answers for
 * it, `gap` when the report simply does not have it yet. A new user-owned table in neither fails.
 */
import type { PGlite } from '@electric-sql/pglite';
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { afterAll, describe, expect, it, vi } from 'vitest';
import * as schema from '#lib/server/db/schema/index.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { collectUserData } = await import('./report');

const leftOut: Record<string, { covered: string } | { gap: string }> = {
	'auth.oauth_access_token': { covered: 'A secret; applicationAuthorizations names the grant it serves.' },
	'auth.oauth_refresh_token': { covered: 'A secret; applicationAuthorizations names the grant it serves.' },
	'auth.two_factor': { covered: 'A secret; the security section states that it is enrolled.' },
	'auth.device_sign_in': { covered: 'A sign-in in progress; the session it issues is in the sessions section.' },
	'analytics.pairing_codes': { covered: "An administrator's short-lived code, not a visitor's data." },
	'notifications.telegram_verification_tokens': { covered: 'A short-lived secret; the link itself is reported.' },
	'desk.workspace_active': { covered: 'Which workspace is open; workspaces are counted.' },
	'desk.file_revision': { covered: 'Earlier versions of files the desk section counts.' },
	'desk.markdown': { covered: 'Content of files the desk section counts.' },
	'desk.record': { covered: 'Content of files the desk section counts.' },
	'desk.spreadsheet': { covered: 'Content of files the desk section counts.' },
	'retrieval.chunk': { covered: 'Derived from retrieval.document.' },
	'retrieval.corpus_map': { covered: 'Derived from retrieval.document.' },

	'admin.announcement_dismissals': { gap: 'Announcements the user closed.' },
	'ai.agent_external_operation': { gap: 'Operations an assistant ran with another service for the user.' },
	'ai.agent_proposal': { gap: 'Changes an assistant proposed to the user, and what they approved.' },
	'auth.grant': { gap: 'Rights the user was given.' },
	'auth.grant_request': { gap: 'Rights the user asked for, with their own reason.' },
	'blog.asset_folder': { gap: 'Folders an author made.' },
	'blog.post': { gap: 'Posts the user wrote; published under their name.' },
	'blog.post_folder': { gap: 'Folders an author made.' },
	'blog.revision': { gap: 'Earlier versions of posts the user wrote.' },
	'desk.folder': { gap: 'Folders on the desk.' },
	'desk.theme': { gap: 'The desk theme in use.' },
	'desk.theme_preset': { gap: 'Desk themes the user saved.' },
	'notifications.notification_settings': { gap: 'Which notifications the user wants.' },
	'notifications.notifications': { gap: 'The notifications themselves.' },
	'notifications.push_subscriptions': { gap: 'Browsers registered for push, with their user agent.' },
	'retrieval.collection': { gap: 'Collections of documents the user gave the assistant.' },
	'retrieval.document': { gap: 'Documents the user gave the assistant.' },
};

const userOwned = (Object.values(schema) as unknown[])
	.filter((value): value is PgTable => is(value, PgTable))
	.map((table) => getTableConfig(table))
	.filter(
		(config) =>
			config.columns.some((column) => column.name === 'user_id') ||
			config.foreignKeys.some(
				(key) =>
					getTableConfig(key.reference().foreignTable).name === 'user' &&
					(key.onDelete === 'cascade' || key.onDelete === 'restrict'),
			),
	)
	.map((config) => `${config.schema}.${config.name}`);

afterAll(async () => {
	await testClient?.close();
});

describe('personal data report coverage', () => {
	it('reads every user-owned table, or the register says why not', async () => {
		await db.insert(schema.user).values({ id: 'u1', name: 'U', email: 'u@example.com' });
		const read = new Set<string>();
		const query = vi.spyOn(testClient, 'query');
		await collectUserData('u1');
		for (const [statement] of query.mock.calls) {
			for (const [, namespace, table] of String(statement).matchAll(/(?:from|join) "(\w+)"\."(\w+)"/g)) {
				read.add(`${namespace}.${table}`);
			}
		}

		expect(userOwned.filter((name) => !read.has(name) && !(name in leftOut))).toEqual([]);
		expect(
			Object.keys(leftOut).filter((name) => read.has(name) || !userOwned.includes(name)),
			'remove these from the register: the report reads them, or no such table belongs to a user',
		).toEqual([]);
	});
});
