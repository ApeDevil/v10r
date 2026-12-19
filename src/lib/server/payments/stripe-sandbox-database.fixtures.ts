export const FIXTURE_SANDBOX_ENDPOINT = 'ep-quiet-sandbox-123456';
export const FIXTURE_SANDBOX_ORIGIN = 'https://payments-sandbox.v10r-team.vercel.app';
export const FIXTURE_SANDBOX_DATABASE_URL = `postgresql://payments_sandbox:pw@${FIXTURE_SANDBOX_ENDPOINT}-pooler.eu-central-1.aws.neon.tech/payments?sslmode=require`;

export const FIXTURE_SANDBOX_ENVIRONMENT: Readonly<Record<string, string>> = {
	PAYMENTS_SURFACE: 'stripe-sandbox',
	PAYMENTS_SANDBOX_DEPLOYMENT: 'payments-sandbox',
	PAYMENTS_SANDBOX_ORIGIN: FIXTURE_SANDBOX_ORIGIN,
	STRIPE_SANDBOX_SECRET_KEY: `sk_test_${'fixture'.repeat(4)}`,
	STRIPE_SANDBOX_WEBHOOK_SECRET: `whsec_${'fixture'.repeat(5)}`,
	PAYMENTS_SANDBOX_DATABASE_URL: FIXTURE_SANDBOX_DATABASE_URL,
	PAYMENTS_SANDBOX_NEON_ENDPOINT: FIXTURE_SANDBOX_ENDPOINT,
	PAYMENTS_SANDBOX_DATABASE_NAME: 'payments',
	PAYMENTS_SANDBOX_DATABASE_ROLE: 'payments_sandbox',
	NEON_DATABASE_URL_PROD: 'postgresql://neondb_owner:pw@ep-sandbox-app-654321.eu-central-1.aws.neon.tech/neondb',
	VERCEL_ENV: 'preview',
	VERCEL_TARGET_ENV: 'payments-sandbox',
	VERCEL_PROJECT_PRODUCTION_URL: 'v10r-payments-sandbox.vercel.app',
};

export const FIXTURE_SANDBOX_REFUSALS: ReadonlyArray<{ name: string; change: Record<string, string | undefined> }> = [
	{ name: 'surface off', change: { PAYMENTS_SURFACE: undefined } },
	{ name: 'production', change: { VERCEL_ENV: 'production' } },
	{ name: 'production target', change: { VERCEL_TARGET_ENV: 'production' } },
	{ name: 'missing deployment identity', change: { VERCEL_ENV: undefined, VERCEL_TARGET_ENV: undefined } },
	{ name: 'unapproved preview', change: { VERCEL_TARGET_ENV: 'preview' } },
	{ name: 'inside the v10r project', change: { VERCEL_PROJECT_PRODUCTION_URL: 'v10r.dev' } },
	{ name: 'unknown project', change: { VERCEL_PROJECT_PRODUCTION_URL: undefined } },
	{ name: 'no approved origin', change: { PAYMENTS_SANDBOX_ORIGIN: undefined } },
	{ name: 'another host', change: { PAYMENTS_SANDBOX_ORIGIN: 'https://other-sandbox.v10r-team.vercel.app' } },
	{ name: 'live key', change: { STRIPE_SANDBOX_SECRET_KEY: `sk_live_${'fixture'.repeat(4)}` } },
	{ name: 'no webhook secret', change: { STRIPE_SANDBOX_WEBHOOK_SECRET: undefined } },
	{ name: 'undeclared role', change: { PAYMENTS_SANDBOX_DATABASE_ROLE: undefined } },
	{
		name: 'pooled endpoint declared',
		change: { PAYMENTS_SANDBOX_NEON_ENDPOINT: `${FIXTURE_SANDBOX_ENDPOINT}-pooler` },
	},
	{ name: 'another database declared', change: { PAYMENTS_SANDBOX_DATABASE_NAME: 'neondb' } },
	{
		name: 'app database endpoint',
		change: {
			NEON_DATABASE_URL_PROD: `postgresql://neondb_owner:pw@${FIXTURE_SANDBOX_ENDPOINT}.eu-central-1.aws.neon.tech/neondb`,
		},
	},
];

export interface ConnectedRoleFixture {
	role?: string;
	database?: string;
	superuser?: boolean;
	neon_superuser?: boolean;
}

export function connectedRoleRow({
	role = 'payments_sandbox',
	database = 'payments',
	superuser = false,
	neon_superuser = false,
}: ConnectedRoleFixture = {}) {
	return {
		role,
		database,
		superuser,
		creates_roles: false,
		creates_databases: false,
		bypasses_rls: false,
		neon_superuser,
	};
}
