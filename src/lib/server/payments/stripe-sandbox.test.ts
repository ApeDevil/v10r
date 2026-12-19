import { describe, expect, it } from 'vitest';
import {
	isStripeSandboxAbsence,
	isStripeSandboxKey,
	readNeonDatabaseIdentity,
	resolveStripeSandbox,
	type StripeSandboxEnvironment,
	type StripeSandboxRefusal,
} from './stripe-sandbox';

const KEY = `sk_test_${'a'.repeat(24)}`;
const WEBHOOK_SECRET = `whsec_${'b'.repeat(32)}`;
const ENDPOINT = 'ep-quiet-sandbox-123456';
const SANDBOX_DATABASE = `postgresql://payments_sandbox:pw@${ENDPOINT}.eu-central-1.aws.neon.tech/payments?sslmode=require`;
const APP_DATABASE =
	'postgresql://neondb_owner:pw@ep-sandbox-app-654321.eu-central-1.aws.neon.tech/neondb?sslmode=require';
const ORIGIN = 'https://payments-sandbox.v10r-team.vercel.app';

const ready: StripeSandboxEnvironment = {
	PAYMENTS_SURFACE: 'stripe-sandbox',
	PAYMENTS_SANDBOX_DEPLOYMENT: 'payments-sandbox',
	PAYMENTS_SANDBOX_ORIGIN: ORIGIN,
	STRIPE_SANDBOX_SECRET_KEY: KEY,
	STRIPE_SANDBOX_WEBHOOK_SECRET: WEBHOOK_SECRET,
	PAYMENTS_SANDBOX_DATABASE_URL: SANDBOX_DATABASE,
	PAYMENTS_SANDBOX_NEON_ENDPOINT: ENDPOINT,
	PAYMENTS_SANDBOX_DATABASE_NAME: 'payments',
	PAYMENTS_SANDBOX_DATABASE_ROLE: 'payments_sandbox',
	NEON_DATABASE_URL_PROD: APP_DATABASE,
	VERCEL_ENV: 'preview',
	VERCEL_TARGET_ENV: 'payments-sandbox',
	VERCEL_PROJECT_PRODUCTION_URL: 'v10r-payments-sandbox.vercel.app',
};

function refusal(environment: StripeSandboxEnvironment, origin = ORIGIN): StripeSandboxRefusal | null {
	const sandbox = resolveStripeSandbox(environment, origin);
	return sandbox.enabled ? null : sandbox.reason;
}

describe('resolveStripeSandbox', () => {
	it('opens only on the approved custom environment, at its origin, with identified sandbox storage', () => {
		expect(resolveStripeSandbox(ready, ORIGIN)).toEqual({
			enabled: true,
			origin: ORIGIN,
			secretKey: KEY,
			webhookSecret: WEBHOOK_SECRET,
			database: {
				url: SANDBOX_DATABASE,
				identity: { endpoint: ENDPOINT, database: 'payments', role: 'payments_sandbox' },
			},
		});
	});

	it('stays off unless the surface names the Stripe sandbox, and has no live value', () => {
		for (const surface of [undefined, '', 'simulator', 'live', 'stripe', 'STRIPE-SANDBOX']) {
			expect(refusal({ ...ready, PAYMENTS_SURFACE: surface })).toBe('switched_off');
		}
	});

	it('is off in production by platform identity or production host, whatever else is configured', () => {
		for (const environment of [
			{ ...ready, VERCEL_ENV: 'production' },
			{ ...ready, VERCEL_ENV: ' Production ' },
			{ ...ready, VERCEL_TARGET_ENV: 'production' },
		]) {
			expect(refusal(environment)).toBe('production');
		}
		for (const origin of ['https://v10r.dev', 'https://www.v10r.dev', 'https://V10R.dev:443', 'not a url']) {
			expect(refusal(ready, origin)).toBe('production');
		}
		expect(refusal({ ...ready, VERCEL_PROJECT_PRODUCTION_URL: 'payments-sandbox.v10r-team.vercel.app' }, ORIGIN)).toBe(
			'production',
		);
	});

	it('refuses a missing or unknown deployment identity and any unapproved preview', () => {
		for (const environment of [
			{ ...ready, VERCEL_ENV: undefined },
			{ ...ready, VERCEL_ENV: 'development' },
			{ ...ready, VERCEL_TARGET_ENV: undefined },
			{ ...ready, VERCEL_TARGET_ENV: 'preview' },
			{ ...ready, VERCEL_TARGET_ENV: 'staging' },
			{ ...ready, PAYMENTS_SANDBOX_DEPLOYMENT: undefined },
			{ ...ready, PAYMENTS_SANDBOX_DEPLOYMENT: '' },
			{ ...ready, PAYMENTS_SANDBOX_DEPLOYMENT: 'preview', VERCEL_TARGET_ENV: 'preview' },
			{ ...ready, PAYMENTS_SANDBOX_DEPLOYMENT: 'development', VERCEL_TARGET_ENV: 'development' },
			{ ...ready, PAYMENTS_SANDBOX_DEPLOYMENT: 'payments sandbox', VERCEL_TARGET_ENV: 'payments sandbox' },
		]) {
			expect(refusal(environment)).toBe('deployment_not_approved');
		}
	});

	it('runs only in a dedicated Vercel project, never inside the v10r project or an unknown one', () => {
		for (const projectUrl of [undefined, '', 'v10r.dev', 'www.v10r.dev', 'https://V10R.dev']) {
			expect(refusal({ ...ready, VERCEL_PROJECT_PRODUCTION_URL: projectUrl })).toBe('project_not_dedicated');
		}
	});

	it('needs one exact https origin from configuration, never a production host', () => {
		for (const origin of [
			undefined,
			'',
			'http://payments-sandbox.v10r-team.vercel.app',
			`${ORIGIN}/`,
			`${ORIGIN}/admin`,
			'https://user@payments-sandbox.v10r-team.vercel.app',
			'payments-sandbox.v10r-team.vercel.app',
			'https://v10r.dev',
		]) {
			expect(refusal({ ...ready, PAYMENTS_SANDBOX_ORIGIN: origin })).toBe('origin_not_approved');
		}
	});

	it('refuses a request whose host is not the approved origin, even with the feature on', () => {
		for (const origin of [
			'https://v10r-git-feature-team.vercel.app',
			'https://payments-sandbox.v10r-team.vercel.app:8443',
			'http://payments-sandbox.v10r-team.vercel.app',
			'https://evil.example',
		]) {
			expect(refusal(ready, origin)).toBe('host_mismatch');
		}
	});

	it('accepts only sk_test_ and rk_test_ keys, an allowlist rather than a denylist', () => {
		for (const key of [`sk_test_${'a'.repeat(24)}`, `rk_test_${'c'.repeat(24)}`])
			expect(isStripeSandboxKey(key)).toBe(true);
		for (const key of [
			undefined,
			'',
			`sk_live_${'a'.repeat(24)}`,
			`rk_live_${'a'.repeat(24)}`,
			`pk_test_${'a'.repeat(24)}`,
			'sk_test_short',
			` sk_test_${'a'.repeat(24)}x y`,
		]) {
			expect(isStripeSandboxKey(key)).toBe(false);
			expect(refusal({ ...ready, STRIPE_SANDBOX_SECRET_KEY: key })).toBe('key_not_sandbox');
		}
	});

	it('needs the webhook signing secret', () => {
		for (const secret of [undefined, '', 'not-a-secret', 'whsec_']) {
			expect(refusal({ ...ready, STRIPE_SANDBOX_WEBHOOK_SECRET: secret })).toBe('webhook_secret_missing');
		}
	});

	it('needs the address and its declared endpoint, database and role', () => {
		for (const name of [
			'PAYMENTS_SANDBOX_DATABASE_URL',
			'PAYMENTS_SANDBOX_NEON_ENDPOINT',
			'PAYMENTS_SANDBOX_DATABASE_NAME',
			'PAYMENTS_SANDBOX_DATABASE_ROLE',
		] as const) {
			expect(refusal({ ...ready, [name]: undefined })).toBe('storage_missing');
			expect(refusal({ ...ready, [name]: ' ' })).toBe('storage_missing');
		}
	});

	it('accepts the direct and the pooled address of the same endpoint, with or without the default port', () => {
		for (const url of [
			SANDBOX_DATABASE,
			`postgresql://payments_sandbox:pw@${ENDPOINT}-pooler.eu-central-1.aws.neon.tech/payments?sslmode=require`,
			`postgres://payments_sandbox:pw@${ENDPOINT}.eu-central-1.aws.neon.tech:5432/payments`,
			`postgresql://payments_sandbox:pw@${ENDPOINT}-pooler.eu-central-1.aws.neon.tech:5432/payments?options=endpoint%3D${ENDPOINT}`,
		]) {
			expect(refusal({ ...ready, PAYMENTS_SANDBOX_DATABASE_URL: url })).toBeNull();
		}
	});

	it('refuses ambiguous addresses before anything connects', () => {
		for (const url of [
			'memory://',
			'not a url',
			'https://example.dev/db',
			'postgresql://payments_sandbox:pw@db.example.dev/payments',
			`postgresql://payments_sandbox:pw@${ENDPOINT}.eu-central-1.aws.neon.tech:6543/payments`,
			`postgresql://payments_sandbox:pw@${ENDPOINT}.eu-central-1.aws.neon.tech/payments?host=ep-production-9.aws.neon.tech`,
			`postgresql://payments_sandbox:pw@${ENDPOINT}.eu-central-1.aws.neon.tech/payments?port=5433`,
			`postgresql://payments_sandbox:pw@${ENDPOINT}.eu-central-1.aws.neon.tech/payments?user=neondb_owner`,
			`postgresql://payments_sandbox:pw@${ENDPOINT}.eu-central-1.aws.neon.tech/payments?dbname=neondb`,
			`postgresql://payments_sandbox:pw@${ENDPOINT}.eu-central-1.aws.neon.tech/payments?options=endpoint%3Dep-production-9`,
			`postgresql://payments_sandbox:pw@${ENDPOINT}.eu-central-1.aws.neon.tech/payments?options=a&options=b`,
			`postgresql://payments_sandbox:pw@${ENDPOINT}.eu-central-1.aws.neon.tech/`,
			`postgresql://:pw@${ENDPOINT}.eu-central-1.aws.neon.tech/payments`,
		]) {
			expect(refusal({ ...ready, PAYMENTS_SANDBOX_DATABASE_URL: url })).toBe('storage_ambiguous');
		}
		for (const endpoint of [`${ENDPOINT}-pooler`, 'quiet-sandbox', 'ep-'])
			expect(refusal({ ...ready, PAYMENTS_SANDBOX_NEON_ENDPOINT: endpoint })).toBe('storage_ambiguous');
	});

	it('refuses an address that is not the declared identity', () => {
		for (const environment of [
			{ ...ready, PAYMENTS_SANDBOX_NEON_ENDPOINT: 'ep-other-sandbox-1' },
			{ ...ready, PAYMENTS_SANDBOX_DATABASE_NAME: 'neondb' },
			{ ...ready, PAYMENTS_SANDBOX_DATABASE_ROLE: 'neondb_owner' },
		]) {
			expect(refusal(environment)).toBe('storage_identity_mismatch');
		}
	});

	it("refuses the app database's endpoint, pooled or direct, and its role", () => {
		const sameEndpoint = `postgresql://payments_sandbox:pw@${ENDPOINT}-pooler.eu-central-1.aws.neon.tech/neondb`;
		const sameRole = 'postgresql://payments_sandbox:pw@ep-sandbox-app-654321.eu-central-1.aws.neon.tech/neondb';
		for (const app of [SANDBOX_DATABASE, sameEndpoint, sameRole]) {
			expect(refusal({ ...ready, NEON_DATABASE_URL_PROD: app })).toBe('storage_not_isolated');
		}
		expect(refusal({ ...ready, NEON_DATABASE_URL_PROD: undefined })).toBeNull();
	});

	it('names which refusals withdraw the surface and which the owner may see', () => {
		for (const reason of [
			'switched_off',
			'production',
			'deployment_not_approved',
			'project_not_dedicated',
			'origin_not_approved',
			'host_mismatch',
		])
			expect(isStripeSandboxAbsence(reason as StripeSandboxRefusal)).toBe(true);
		for (const reason of ['key_not_sandbox', 'webhook_secret_missing', 'storage_missing', 'storage_not_isolated'])
			expect(isStripeSandboxAbsence(reason as StripeSandboxRefusal)).toBe(false);
	});
});

describe('readNeonDatabaseIdentity', () => {
	it('reads one endpoint for the direct and the pooled host', () => {
		const identity = { endpoint: ENDPOINT, database: 'payments', role: 'payments_sandbox' };
		expect(readNeonDatabaseIdentity(SANDBOX_DATABASE)).toEqual(identity);
		expect(
			readNeonDatabaseIdentity(
				`postgresql://payments_sandbox:pw@${ENDPOINT}-pooler.eu-central-1.aws.neon.tech/payments`,
			),
		).toEqual(identity);
	});

	it('decodes percent-encoded names', () => {
		expect(
			readNeonDatabaseIdentity(`postgresql://pay%2Dments:pw@${ENDPOINT}.eu-central-1.aws.neon.tech/pay%5Fdb`),
		).toEqual({ endpoint: ENDPOINT, database: 'pay_db', role: 'pay-ments' });
	});
});
