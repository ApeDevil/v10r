import type { PaymentStore } from './contract';
import { createNeonPaymentSession } from './neon-payment-session';
import { createSqlPaymentStore, type PaymentSqlQueries, preparePaymentStore } from './sql-payment-store';
import type { NeonDatabaseIdentity, SandboxDatabase } from './stripe-sandbox';

export type SandboxDatabaseRefusal = 'identity_mismatch' | 'privileged_role';

export class SandboxDatabaseRefusedError extends Error {
	constructor(readonly reason: SandboxDatabaseRefusal) {
		super(`The payments sandbox database was refused: ${reason}`);
		this.name = 'SandboxDatabaseRefusedError';
	}
}

interface ConnectedRole {
	role: string;
	database: string;
	superuser: boolean;
	creates_roles: boolean;
	creates_databases: boolean;
	bypasses_rls: boolean;
	neon_superuser: boolean;
}

const CONNECTED_ROLE = `
SELECT current_user AS role,
       current_database() AS database,
       r.rolsuper AS superuser,
       r.rolcreaterole AS creates_roles,
       r.rolcreatedb AS creates_databases,
       r.rolbypassrls AS bypasses_rls,
       EXISTS (
         SELECT 1 FROM pg_roles s
         WHERE s.rolname = 'neon_superuser' AND pg_has_role(current_user, s.oid, 'member')
       ) AS neon_superuser
FROM pg_roles r
WHERE r.rolname = current_user`;

export async function verifySandboxDatabase(
	db: PaymentSqlQueries,
	identity: Pick<NeonDatabaseIdentity, 'database' | 'role'>,
): Promise<SandboxDatabaseRefusal | null> {
	const { rows } = await db.query<ConnectedRole>(CONNECTED_ROLE);
	const connected = rows[0];
	if (!connected || connected.role !== identity.role || connected.database !== identity.database)
		return 'identity_mismatch';
	if (
		connected.superuser ||
		connected.creates_roles ||
		connected.creates_databases ||
		connected.bypasses_rls ||
		connected.neon_superuser
	) {
		return 'privileged_role';
	}
	return null;
}

let opened: { url: string; store: Promise<PaymentStore> } | null = null;

export function openStripeSandboxStore(database: SandboxDatabase): Promise<PaymentStore> {
	if (opened?.url === database.url) return opened.store;
	const store = (async () => {
		const session = createNeonPaymentSession(database.url);
		const refusal = await verifySandboxDatabase(session, database.identity);
		if (refusal) throw new SandboxDatabaseRefusedError(refusal);
		await preparePaymentStore(session);
		return createSqlPaymentStore(session);
	})();
	opened = { url: database.url, store };
	store.catch(() => {
		if (opened?.store === store) opened = null;
	});
	return store;
}
