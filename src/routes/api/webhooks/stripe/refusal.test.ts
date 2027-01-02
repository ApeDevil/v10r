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
const limiter = vi.hoisted(() => ({ limit: vi.fn(async () => ({ success: true, reset: 0 })) }));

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
vi.mock('#lib/server/http/rate-limit.ts', () => ({ createLimiter: () => limiter }));

const { POST } = await import('./+server');

function delivery(origin = FIXTURE_SANDBOX_ORIGIN) {
	const url = new URL('/api/webhooks/stripe', origin);
	const request = new Request(url, {
		method: 'POST',
		headers: { 'stripe-signature': 't=1,v1=00', 'content-type': 'application/json' },
		body: '{}',
	});
	return { url, request, locals: { clientIp: '203.0.113.9' } } as unknown as Parameters<typeof POST>[0];
}

beforeEach(() => {
	Object.assign(process.env, FIXTURE_SANDBOX_ENVIRONMENT);
	database.pools.length = 0;
	database.statements.length = 0;
	database.connected = connectedRoleRow();
	adapter.readStripeSandboxDelivery.mockResolvedValue({
		kind: 'event',
		event: {
			id: 'evt_fixture',
			type: 'checkout_completed',
			sessionId: 'cs_test_fixture',
			attemptId: null,
			amount: { cents: 1000, currency: 'EUR' },
			paymentStatus: 'paid',
		},
	});
});

afterEach(() => {
	for (const name of Object.keys(FIXTURE_SANDBOX_ENVIRONMENT)) delete process.env[name];
	vi.clearAllMocks();
});

describe('Stripe webhook refusals', () => {
	for (const { name, change } of FIXTURE_SANDBOX_REFUSALS) {
		it(`answers 404 before reading the body, the limiter or the database: ${name}`, async () => {
			for (const [variable, value] of Object.entries(change)) {
				if (value === undefined) delete process.env[variable];
				else process.env[variable] = value;
			}
			expect((await POST(delivery())).status).toBe(404);
			expect(limiter.limit).not.toHaveBeenCalled();
			expect(adapter.readStripeSandboxDelivery).not.toHaveBeenCalled();
			expect(database.pools).toEqual([]);
		});
	}

	it('answers 404 on a host other than the approved origin, the feature on', async () => {
		expect((await POST(delivery('https://v10r-git-other-team.vercel.app'))).status).toBe(404);
		expect(adapter.readStripeSandboxDelivery).not.toHaveBeenCalled();
		expect(database.pools).toEqual([]);
	});

	it('answers 400 to a bad signature and to a live event without opening the database', async () => {
		for (const refused of [{ kind: 'invalid_signature' }, { kind: 'live' }]) {
			adapter.readStripeSandboxDelivery.mockResolvedValueOnce(refused);
			expect((await POST(delivery())).status).toBe(400);
		}
		expect(database.pools).toEqual([]);
	});

	it('answers 413 to an oversized body before checking its signature', async () => {
		const oversized = delivery();
		Object.assign(oversized, {
			request: new Request(oversized.url, {
				method: 'POST',
				headers: { 'stripe-signature': 't=1,v1=00' },
				body: 'x'.repeat(64 * 1024 + 1),
			}),
		});
		expect((await POST(oversized)).status).toBe(413);
		expect(adapter.readStripeSandboxDelivery).not.toHaveBeenCalled();
		expect(database.pools).toEqual([]);
	});

	it('refuses a privileged connected role before creating the schema or recording', async () => {
		database.connected = connectedRoleRow({ neon_superuser: true });
		expect((await POST(delivery())).status).toBe(503);
		expect(database.statements.filter((sql) => /CREATE|INSERT|UPDATE/.test(sql))).toEqual([]);
	});
});
