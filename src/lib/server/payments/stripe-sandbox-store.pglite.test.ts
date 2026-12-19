import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { verifySandboxDatabase } from './stripe-sandbox-store';

const DATABASE = 'template1';
const ROLES = `
	CREATE ROLE payments_sandbox LOGIN;
	CREATE ROLE neon_superuser NOLOGIN;
	CREATE ROLE console_role LOGIN IN ROLE neon_superuser;
	CREATE ROLE role_maker LOGIN CREATEROLE;
	CREATE ROLE database_maker LOGIN CREATEDB;
	CREATE ROLE rls_bypasser LOGIN BYPASSRLS;
`;

let cluster: File | Blob;
const open: PGlite[] = [];

async function connectAs(username: string): Promise<PGlite> {
	const client = new PGlite({ loadDataDir: cluster, username });
	open.push(client);
	return client;
}

beforeAll(async () => {
	const owner = new PGlite();
	await owner.exec(ROLES);
	cluster = await owner.dumpDataDir('none');
	await owner.close();
});

afterEach(async () => {
	await Promise.all(open.splice(0).map((client) => client.close()));
});

describe('verifySandboxDatabase against the Postgres catalog', () => {
	it('accepts a plain role created in SQL', async () => {
		const session = await connectAs('payments_sandbox');
		expect(await verifySandboxDatabase(session, { database: DATABASE, role: 'payments_sandbox' })).toBeNull();
	});

	it('refuses a superuser session', async () => {
		const session = await connectAs('postgres');
		expect(await verifySandboxDatabase(session, { database: DATABASE, role: 'postgres' })).toBe('privileged_role');
	});

	it("refuses a member of Neon's administrator role and roles that create roles or databases", async () => {
		for (const role of ['console_role', 'role_maker', 'database_maker', 'rls_bypasser']) {
			const session = await connectAs(role);
			expect(await verifySandboxDatabase(session, { database: DATABASE, role })).toBe('privileged_role');
		}
	});

	it('refuses a session connected as another role or to another database', async () => {
		const session = await connectAs('payments_sandbox');
		expect(await verifySandboxDatabase(session, { database: DATABASE, role: 'someone_else' })).toBe(
			'identity_mismatch',
		);
		expect(await verifySandboxDatabase(session, { database: 'payments', role: 'payments_sandbox' })).toBe(
			'identity_mismatch',
		);
	});
});
