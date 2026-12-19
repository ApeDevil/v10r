import type { AttemptLimit } from './contract';

export interface StripeSandboxEnvironment {
	PAYMENTS_SURFACE?: string;
	PAYMENTS_SANDBOX_DEPLOYMENT?: string;
	PAYMENTS_SANDBOX_ORIGIN?: string;
	STRIPE_SANDBOX_SECRET_KEY?: string;
	STRIPE_SANDBOX_WEBHOOK_SECRET?: string;
	PAYMENTS_SANDBOX_DATABASE_URL?: string;
	PAYMENTS_SANDBOX_NEON_ENDPOINT?: string;
	PAYMENTS_SANDBOX_DATABASE_NAME?: string;
	PAYMENTS_SANDBOX_DATABASE_ROLE?: string;
	NEON_DATABASE_URL_PROD?: string;
	VERCEL_ENV?: string;
	VERCEL_TARGET_ENV?: string;
	VERCEL_PROJECT_PRODUCTION_URL?: string;
}

export type StripeSandboxAbsence =
	| 'switched_off'
	| 'production'
	| 'deployment_not_approved'
	| 'project_not_dedicated'
	| 'origin_not_approved'
	| 'host_mismatch';

export type StripeSandboxRefusal =
	| StripeSandboxAbsence
	| 'key_not_sandbox'
	| 'webhook_secret_missing'
	| 'storage_missing'
	| 'storage_ambiguous'
	| 'storage_identity_mismatch'
	| 'storage_not_isolated';

export interface NeonDatabaseIdentity {
	endpoint: string;
	database: string;
	role: string;
}

export interface SandboxDatabase {
	url: string;
	identity: NeonDatabaseIdentity;
}

export type StripeSandbox =
	| { enabled: true; origin: string; secretKey: string; webhookSecret: string; database: SandboxDatabase }
	| { enabled: false; reason: StripeSandboxRefusal };

export const STRIPE_SANDBOX_SURFACE = 'stripe-sandbox';
export const STRIPE_SANDBOX_ATTEMPT_LIMIT: AttemptLimit = { attempts: 10, windowSeconds: 3600 };
export const STRIPE_SANDBOX_DASHBOARD_URL = 'https://dashboard.stripe.com/test/payments';
export const PRODUCTION_HOSTS: ReadonlySet<string> = new Set(['v10r.dev', 'www.v10r.dev']);

const STRIPE_SANDBOX_ABSENCES: ReadonlySet<StripeSandboxRefusal> = new Set<StripeSandboxAbsence>([
	'switched_off',
	'production',
	'deployment_not_approved',
	'project_not_dedicated',
	'origin_not_approved',
	'host_mismatch',
]);
const SYSTEM_ENVIRONMENTS: ReadonlySet<string> = new Set(['production', 'preview', 'development']);
const CUSTOM_ENVIRONMENT = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SANDBOX_KEY = /^(sk|rk)_test_[A-Za-z0-9]{16,}$/;
const WEBHOOK_SECRET = /^whsec_[A-Za-z0-9+/=_-]{16,}$/;
const POSTGRES_PROTOCOLS = new Set(['postgres:', 'postgresql:']);
const NEON_HOST = /^(ep-[a-z0-9]+(?:-[a-z0-9]+)*?)(-pooler)?\.([a-z0-9-]+\.)+neon\.tech$/;
const NEON_ENDPOINT = /^ep-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const POSTGRES_DEFAULT_PORT = '5432';
const CONNECTION_OVERRIDES = ['host', 'hostaddr', 'port', 'dbname', 'user', 'service'];
const OPTIONS_ENDPOINT = /(?:^|\s)endpoint=([^\s]+)/;

export function isStripeSandboxKey(key: string | undefined): key is string {
	return typeof key === 'string' && SANDBOX_KEY.test(key);
}

export function isStripeSandboxAbsence(reason: StripeSandboxRefusal): reason is StripeSandboxAbsence {
	return STRIPE_SANDBOX_ABSENCES.has(reason);
}

function hostOf(value: string | undefined): string | null {
	const trimmed = value?.trim().toLowerCase();
	if (!trimmed) return null;
	try {
		return new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`).hostname;
	} catch {
		return null;
	}
}

function approvedOrigin(value: string | undefined): string | null {
	const configured = value?.trim();
	if (!configured) return null;
	try {
		const parsed = new URL(configured);
		return parsed.protocol === 'https:' && parsed.origin === configured ? configured : null;
	} catch {
		return null;
	}
}

function decoded(value: string): string | null {
	try {
		return decodeURIComponent(value);
	} catch {
		return null;
	}
}

export function readNeonDatabaseIdentity(url: string): NeonDatabaseIdentity | null {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return null;
	}
	if (!POSTGRES_PROTOCOLS.has(parsed.protocol)) return null;
	const host = NEON_HOST.exec(parsed.hostname.toLowerCase());
	if (!host) return null;
	if (parsed.port !== '' && parsed.port !== POSTGRES_DEFAULT_PORT) return null;
	if (CONNECTION_OVERRIDES.some((name) => parsed.searchParams.has(name))) return null;
	const endpoint = host[1];
	const options = parsed.searchParams.getAll('options');
	if (options.length > 1) return null;
	const optionsEndpoint = options[0] === undefined ? null : OPTIONS_ENDPOINT.exec(options[0]);
	if (optionsEndpoint && optionsEndpoint[1].toLowerCase() !== endpoint) return null;
	const database = decoded(parsed.pathname.replace(/^\//, ''));
	const role = decoded(parsed.username);
	if (!database || database.includes('/') || !role) return null;
	return { endpoint, database, role };
}

function productionEndpoint(url: string | undefined): string | null {
	const trimmed = url?.trim();
	if (!trimmed) return null;
	const neon = readNeonDatabaseIdentity(trimmed);
	if (neon) return neon.endpoint;
	try {
		const parsed = new URL(trimmed);
		return `${parsed.hostname.toLowerCase()}:${parsed.port || POSTGRES_DEFAULT_PORT}`;
	} catch {
		return null;
	}
}

function resolveSandboxDatabase(
	environment: StripeSandboxEnvironment,
): { database: SandboxDatabase } | { reason: StripeSandboxRefusal } {
	const url = environment.PAYMENTS_SANDBOX_DATABASE_URL?.trim();
	const declared = {
		endpoint: environment.PAYMENTS_SANDBOX_NEON_ENDPOINT?.trim().toLowerCase(),
		database: environment.PAYMENTS_SANDBOX_DATABASE_NAME?.trim(),
		role: environment.PAYMENTS_SANDBOX_DATABASE_ROLE?.trim(),
	};
	if (!url || !declared.endpoint || !declared.database || !declared.role) return { reason: 'storage_missing' };
	if (!NEON_ENDPOINT.test(declared.endpoint) || declared.endpoint.endsWith('-pooler'))
		return { reason: 'storage_ambiguous' };
	const identity = readNeonDatabaseIdentity(url);
	if (!identity) return { reason: 'storage_ambiguous' };
	if (
		identity.endpoint !== declared.endpoint ||
		identity.database !== declared.database ||
		identity.role !== declared.role
	) {
		return { reason: 'storage_identity_mismatch' };
	}
	const production = productionEndpoint(environment.NEON_DATABASE_URL_PROD);
	const productionRole = readNeonDatabaseIdentity(environment.NEON_DATABASE_URL_PROD?.trim() ?? '')?.role;
	if (production === identity.endpoint || productionRole === identity.role) return { reason: 'storage_not_isolated' };
	return { database: { url, identity } };
}

export function resolveStripeSandbox(environment: StripeSandboxEnvironment, requestOrigin: string): StripeSandbox {
	if (environment.PAYMENTS_SURFACE?.trim() !== STRIPE_SANDBOX_SURFACE)
		return { enabled: false, reason: 'switched_off' };

	const vercelEnv = environment.VERCEL_ENV?.trim().toLowerCase();
	const targetEnv = environment.VERCEL_TARGET_ENV?.trim().toLowerCase();
	const requestHost = hostOf(requestOrigin);
	const productionHosts = new Set(PRODUCTION_HOSTS);
	const projectProductionHost = hostOf(environment.VERCEL_PROJECT_PRODUCTION_URL);
	if (projectProductionHost) productionHosts.add(projectProductionHost);
	if (
		vercelEnv === 'production' ||
		targetEnv === 'production' ||
		requestHost === null ||
		productionHosts.has(requestHost)
	) {
		return { enabled: false, reason: 'production' };
	}

	const approvedDeployment = environment.PAYMENTS_SANDBOX_DEPLOYMENT?.trim().toLowerCase();
	if (
		!vercelEnv ||
		vercelEnv === 'development' ||
		!approvedDeployment ||
		!CUSTOM_ENVIRONMENT.test(approvedDeployment) ||
		SYSTEM_ENVIRONMENTS.has(approvedDeployment) ||
		targetEnv !== approvedDeployment
	) {
		return { enabled: false, reason: 'deployment_not_approved' };
	}
	if (!projectProductionHost || PRODUCTION_HOSTS.has(projectProductionHost))
		return { enabled: false, reason: 'project_not_dedicated' };

	const origin = approvedOrigin(environment.PAYMENTS_SANDBOX_ORIGIN);
	if (!origin || productionHosts.has(new URL(origin).hostname))
		return { enabled: false, reason: 'origin_not_approved' };
	if (requestOrigin !== origin) return { enabled: false, reason: 'host_mismatch' };

	const secretKey = environment.STRIPE_SANDBOX_SECRET_KEY?.trim();
	if (!isStripeSandboxKey(secretKey)) return { enabled: false, reason: 'key_not_sandbox' };
	const webhookSecret = environment.STRIPE_SANDBOX_WEBHOOK_SECRET?.trim();
	if (!webhookSecret || !WEBHOOK_SECRET.test(webhookSecret))
		return { enabled: false, reason: 'webhook_secret_missing' };

	const storage = resolveSandboxDatabase(environment);
	if ('reason' in storage) return { enabled: false, reason: storage.reason };
	return { enabled: true, origin, secretKey, webhookSecret, database: storage.database };
}
