import type { AttemptLimit } from './contract';

export interface StripeSandboxEnvironment {
	PAYMENTS_SURFACE?: string;
	STRIPE_SANDBOX_SECRET_KEY?: string;
	STRIPE_SANDBOX_WEBHOOK_SECRET?: string;
	PAYMENTS_SANDBOX_DATABASE_URL?: string;
	NEON_DATABASE_URL_PROD?: string;
	VERCEL_ENV?: string;
}

export type StripeSandboxRefusal =
	| 'switched_off'
	| 'production'
	| 'key_not_sandbox'
	| 'webhook_secret_missing'
	| 'storage_missing'
	| 'storage_not_isolated';

export type StripeSandbox =
	| { enabled: true; secretKey: string; webhookSecret: string; databaseUrl: string }
	| { enabled: false; reason: StripeSandboxRefusal };

export const STRIPE_SANDBOX_SURFACE = 'stripe-sandbox';
export const STRIPE_SANDBOX_ATTEMPT_LIMIT: AttemptLimit = { attempts: 10, windowSeconds: 3600 };
export const STRIPE_SANDBOX_DASHBOARD_URL = 'https://dashboard.stripe.com/test/payments';
export const PRODUCTION_HOSTS: ReadonlySet<string> = new Set(['v10r.dev', 'www.v10r.dev']);

const SANDBOX_KEY = /^(sk|rk)_test_[A-Za-z0-9]{16,}$/;
const WEBHOOK_SECRET = /^whsec_[A-Za-z0-9+/=_-]{16,}$/;
const POSTGRES_PROTOCOLS = new Set(['postgres:', 'postgresql:']);

export function isStripeSandboxKey(key: string | undefined): key is string {
	return typeof key === 'string' && SANDBOX_KEY.test(key);
}

function databaseHost(url: string | undefined): string | null {
	if (!url) return null;
	try {
		const parsed = new URL(url);
		if (!POSTGRES_PROTOCOLS.has(parsed.protocol) || !parsed.hostname) return null;
		return `${parsed.hostname.toLowerCase()}:${parsed.port}`;
	} catch {
		return null;
	}
}

export function resolveStripeSandbox(environment: StripeSandboxEnvironment, requestHost: string): StripeSandbox {
	if (environment.PAYMENTS_SURFACE?.trim() !== STRIPE_SANDBOX_SURFACE)
		return { enabled: false, reason: 'switched_off' };
	const host = requestHost.toLowerCase().replace(/:\d+$/, '');
	if (environment.VERCEL_ENV?.trim().toLowerCase() === 'production' || PRODUCTION_HOSTS.has(host)) {
		return { enabled: false, reason: 'production' };
	}
	const secretKey = environment.STRIPE_SANDBOX_SECRET_KEY?.trim();
	if (!isStripeSandboxKey(secretKey)) return { enabled: false, reason: 'key_not_sandbox' };
	const webhookSecret = environment.STRIPE_SANDBOX_WEBHOOK_SECRET?.trim();
	if (!webhookSecret || !WEBHOOK_SECRET.test(webhookSecret))
		return { enabled: false, reason: 'webhook_secret_missing' };
	const databaseUrl = environment.PAYMENTS_SANDBOX_DATABASE_URL?.trim();
	const sandboxDatabase = databaseHost(databaseUrl);
	if (!databaseUrl || !sandboxDatabase) return { enabled: false, reason: 'storage_missing' };
	const productionUrl = environment.NEON_DATABASE_URL_PROD?.trim();
	if (productionUrl && (productionUrl === databaseUrl || databaseHost(productionUrl) === sandboxDatabase)) {
		return { enabled: false, reason: 'storage_not_isolated' };
	}
	return { enabled: true, secretKey, webhookSecret, databaseUrl };
}
