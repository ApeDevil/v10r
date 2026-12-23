import { beforeEach, describe, expect, it, vi } from 'vitest';

const authorizations = vi.hoisted(() => ({
	listApplicationAuthorizations: vi.fn(),
	revokeApplicationAuthorization: vi.fn(),
}));
const ledgers = vi.hoisted(() => ({ defaultAllowanceLedger: vi.fn() }));
vi.mock('#lib/server/auth/application-authorizations.ts', () => authorizations);
vi.mock('#lib/server/auth/index.ts', () => ({ siteUrl: new URL('https://site.example') }));
vi.mock('#lib/server/http/allowance-ledger.ts', () => ledgers);
vi.mock('#lib/server/db/notifications/queries.ts', () => ({
	getMessagingLinks: vi.fn().mockResolvedValue({ telegram: false, discord: false }),
}));

const { load, actions } = await import('./+page.server');

type LoadEvent = Parameters<typeof load>[0];
type ActionEvent = Parameters<typeof actions.usage>[0];
const locals = { user: { id: 'user-1' }, locale: 'en' };

const PATTERN_READER = {
	id: 'authorization-1',
	identity: { kind: 'verified-domain', domain: 'agent.example', recognizedAs: null, declaredName: 'Agent' },
	scopes: ['mcp:patterns:read'],
	resources: ['https://site.example/api/mcp/patterns'],
	authorizedAt: new Date('2026-12-01T10:00:00Z'),
	updatedAt: new Date('2026-12-01T10:00:00Z'),
	lastRenewedAt: null,
};

beforeEach(() => vi.clearAllMocks());

describe('/account/connections while MCP_PATTERNS_SURFACE is unset', () => {
	it('lists the connection without any allowance or usage control', async () => {
		authorizations.listApplicationAuthorizations.mockResolvedValue([PATTERN_READER]);
		const data = await load({ locals, setHeaders() {} } as unknown as LoadEvent);
		expect(data?.authorizations).toMatchObject([
			{ name: 'Agent', verifiedDomain: 'agent.example', lastActivity: null, staysConnected: false },
		]);
		expect(data?.allowance).toBeNull();
	});

	it('answers a usage request as not found, before any store', async () => {
		expect(await actions.usage({ locals } as unknown as ActionEvent)).toMatchObject({ status: 404 });
		expect(ledgers.defaultAllowanceLedger).not.toHaveBeenCalled();
	});

	it('sends a signed-out visitor to sign in', async () => {
		await expect(load({ locals: { user: null, locale: 'en' } } as unknown as LoadEvent)).rejects.toMatchObject({
			status: 303,
		});
		expect(authorizations.listApplicationAuthorizations).not.toHaveBeenCalled();
	});
});
