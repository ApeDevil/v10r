import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	connectedRoleRow,
	FIXTURE_SANDBOX_ENVIRONMENT,
	FIXTURE_SANDBOX_ORIGIN,
	FIXTURE_SANDBOX_REFUSALS,
} from '#lib/server/payments/stripe-sandbox-database.fixtures.ts';

const database = vi.hoisted(() => ({
	pools: [] as string[],
	statements: [] as string[],
	connected: {} as Record<string, unknown>,
}));
const adapter = vi.hoisted(() => ({
	createStripeSandboxProvider: vi.fn(),
	readStripeSandboxDelivery: vi.fn(),
}));

vi.mock('@neondatabase/serverless', () => ({
	Pool: class {
		constructor({ connectionString }: { connectionString: string }) {
			database.pools.push(connectionString);
		}
		async connect() {
			return {
				async query(sql: string) {
					database.statements.push(sql);
					return { rows: sql.includes('current_user') ? [database.connected] : [] };
				},
				release() {},
			};
		}
	},
}));
vi.mock('#lib/server/payments/stripe.adapter.ts', () => adapter);
vi.mock('#lib/server/http/guards.ts', () => ({
	requireAdmin: () => ({ user: { id: 'owner-a' }, session: {} }),
}));

const { GET, POST } = await import('./+server');

type Handler = typeof GET;

function event(method: 'GET' | 'POST', origin = FIXTURE_SANDBOX_ORIGIN) {
	const url = new URL('/admin/payments', origin);
	const request = new Request(url, {
		method,
		headers: method === 'POST' ? { origin } : {},
		body: method === 'POST' ? new URLSearchParams({ cents: '1000', requestKey: crypto.randomUUID() }) : undefined,
	});
	return { url, request, locals: {} } as unknown as Parameters<Handler>[0];
}

async function status(handler: Handler, input: Parameters<Handler>[0]): Promise<number> {
	try {
		return (await handler(input)).status;
	} catch (thrown) {
		return (thrown as { status: number }).status;
	}
}

const schemaStatements = () => database.statements.filter((sql) => /CREATE|INSERT|UPDATE/.test(sql));

beforeEach(() => {
	Object.assign(process.env, FIXTURE_SANDBOX_ENVIRONMENT);
	database.pools.length = 0;
	database.statements.length = 0;
	database.connected = connectedRoleRow();
});

afterEach(() => {
	for (const name of Object.keys(FIXTURE_SANDBOX_ENVIRONMENT)) delete process.env[name];
	vi.clearAllMocks();
});

describe('/admin/payments refusals', () => {
	for (const { name, change } of FIXTURE_SANDBOX_REFUSALS) {
		it(`opens no database and calls no provider when refused: ${name}`, async () => {
			for (const [variable, value] of Object.entries(change)) {
				if (value === undefined) delete process.env[variable];
				else process.env[variable] = value;
			}
			expect([404, 200]).toContain(await status(GET, event('GET')));
			expect([404, 409]).toContain(await status(POST, event('POST')));
			expect(database.pools).toEqual([]);
			expect(database.statements).toEqual([]);
			expect(adapter.createStripeSandboxProvider).not.toHaveBeenCalled();
		});
	}

	it('answers 404 on a host other than the approved origin, the feature on', async () => {
		const elsewhere = 'https://v10r-git-other-team.vercel.app';
		expect(await status(GET, event('GET', elsewhere))).toBe(404);
		expect(await status(POST, event('POST', elsewhere))).toBe(404);
		expect(database.pools).toEqual([]);
	});

	it('refuses a privileged or unexpected connected role before creating the schema', async () => {
		for (const connected of [
			connectedRoleRow({ superuser: true }),
			connectedRoleRow({ neon_superuser: true }),
			connectedRoleRow({ role: 'neondb_owner' }),
			connectedRoleRow({ database: 'neondb' }),
		]) {
			database.connected = connected;
			const page = await GET(event('GET'));
			expect(await page.text()).toContain('Disabled:');
			expect(await status(POST, event('POST'))).toBe(409);
		}
		expect(schemaStatements()).toEqual([]);
		expect(adapter.createStripeSandboxProvider).not.toHaveBeenCalled();
	});

	it('creates the schema only for the declared, unprivileged role on the approved origin', async () => {
		const page = await GET(event('GET'));
		expect(await page.text()).toContain('Sandbox ready.');
		expect(database.pools).toHaveLength(1);
		expect(schemaStatements().length).toBeGreaterThan(0);
	});
});
