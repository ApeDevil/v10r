import { describe, expect, it } from 'vitest';
import { isStripeSandboxKey, resolveStripeSandbox, type StripeSandboxEnvironment } from './stripe-sandbox';

const KEY = `sk_test_${'a'.repeat(24)}`;
const WEBHOOK_SECRET = `whsec_${'b'.repeat(32)}`;
const SANDBOX_DATABASE = 'postgresql://sandbox:pw@ep-sandbox-1.eu-central-1.aws.neon.tech/payments?sslmode=require';
const PRODUCTION_DATABASE = 'postgresql://app:pw@ep-production-9.eu-central-1.aws.neon.tech/neondb?sslmode=require';
const HOST = 'payments-sandbox.example.dev';

const ready: StripeSandboxEnvironment = {
	PAYMENTS_SURFACE: 'stripe-sandbox',
	STRIPE_SANDBOX_SECRET_KEY: KEY,
	STRIPE_SANDBOX_WEBHOOK_SECRET: WEBHOOK_SECRET,
	PAYMENTS_SANDBOX_DATABASE_URL: SANDBOX_DATABASE,
	NEON_DATABASE_URL_PROD: PRODUCTION_DATABASE,
	VERCEL_ENV: 'preview',
};

describe('resolveStripeSandbox', () => {
	it('opens on a nonproduction deployment with test keys and isolated storage', () => {
		expect(resolveStripeSandbox(ready, HOST)).toEqual({
			enabled: true,
			secretKey: KEY,
			webhookSecret: WEBHOOK_SECRET,
			databaseUrl: SANDBOX_DATABASE,
		});
	});

	it('stays off unless the surface names the Stripe sandbox, and has no live value', () => {
		for (const surface of [undefined, '', 'simulator', 'live', 'stripe', 'STRIPE-SANDBOX']) {
			expect(resolveStripeSandbox({ ...ready, PAYMENTS_SURFACE: surface }, HOST)).toEqual({
				enabled: false,
				reason: 'switched_off',
			});
		}
	});

	it('is off in production whatever else is configured', () => {
		for (const vercelEnv of ['production', ' Production ']) {
			expect(resolveStripeSandbox({ ...ready, VERCEL_ENV: vercelEnv }, HOST)).toEqual({
				enabled: false,
				reason: 'production',
			});
		}
		for (const host of ['v10r.dev', 'www.v10r.dev', 'V10R.dev:443']) {
			expect(resolveStripeSandbox(ready, host)).toEqual({ enabled: false, reason: 'production' });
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
			expect(resolveStripeSandbox({ ...ready, STRIPE_SANDBOX_SECRET_KEY: key }, HOST)).toEqual({
				enabled: false,
				reason: 'key_not_sandbox',
			});
		}
	});

	it('needs the webhook signing secret', () => {
		for (const secret of [undefined, '', 'not-a-secret', 'whsec_']) {
			expect(resolveStripeSandbox({ ...ready, STRIPE_SANDBOX_WEBHOOK_SECRET: secret }, HOST)).toEqual({
				enabled: false,
				reason: 'webhook_secret_missing',
			});
		}
	});

	it('needs its own Postgres storage, never the production database', () => {
		for (const url of [undefined, '', 'memory://', 'https://example.dev/db', 'not a url']) {
			expect(resolveStripeSandbox({ ...ready, PAYMENTS_SANDBOX_DATABASE_URL: url }, HOST)).toEqual({
				enabled: false,
				reason: 'storage_missing',
			});
		}
		const sameHost = 'postgres://other:pw@EP-PRODUCTION-9.eu-central-1.aws.neon.tech/payments';
		for (const url of [PRODUCTION_DATABASE, sameHost]) {
			expect(resolveStripeSandbox({ ...ready, PAYMENTS_SANDBOX_DATABASE_URL: url }, HOST)).toEqual({
				enabled: false,
				reason: 'storage_not_isolated',
			});
		}
	});
});
