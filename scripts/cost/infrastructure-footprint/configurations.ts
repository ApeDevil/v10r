export const CRON_SECRET = 'footprint-cron-secret-not-for-any-deployment';

export type ConfigurationName = 'static-only' | 'minimal-dynamic' | 'without-redis' | 'full-service';

export interface Configuration {
	name: ConfigurationName;
	functions: boolean;
	services: readonly ('postgres' | 'redis' | 'mail')[];
	/** Every variable the configuration sets by hand; nothing else reaches the functions. */
	variables: Readonly<Record<string, string>>;
}

/** Without either of these a function does not start. */
export const REQUIRED_VARIABLES = {
	ALTCHA_HMAC_KEY: 'fake-altcha-hmac-key-not-for-any-deployment',
	ENCRYPTION_KEY: 'fa'.repeat(32),
};
const ACCOUNTS = {
	BETTER_AUTH_SECRET: 'fake-better-auth-secret-not-for-any-deployment',
	BETTER_AUTH_URL: 'http://localhost',
	GITHUB_CLIENT_ID: 'fake',
	GITHUB_CLIENT_SECRET: 'fake',
	GOOGLE_CLIENT_ID: 'fake',
	GOOGLE_CLIENT_SECRET: 'fake',
	NEON_DATABASE_URL_PROD: 'postgres://local:local@footprint.local.neon.tech/v10r',
	RESEND_API_KEY: 'fake',
	CRON_SECRET,
};
const REDIS = {
	UPSTASH_REDIS_REST_URL: 'https://footprint.upstash.io',
	UPSTASH_REDIS_REST_TOKEN: 'fake',
};

/** In order of standing parts. */
export const CONFIGURATIONS: readonly Configuration[] = [
	{ name: 'static-only', functions: false, services: [], variables: {} },
	{ name: 'minimal-dynamic', functions: true, services: [], variables: REQUIRED_VARIABLES },
	{
		name: 'without-redis',
		functions: true,
		services: ['postgres', 'mail'],
		variables: { ...REQUIRED_VARIABLES, ...ACCOUNTS },
	},
	{
		name: 'full-service',
		functions: true,
		services: ['postgres', 'redis', 'mail'],
		variables: { ...REQUIRED_VARIABLES, ...ACCOUNTS, ...REDIS },
	},
];

/** What the platform sets by itself. */
export const PLATFORM_VARIABLES = { NODE_ENV: 'production', VERCEL: '1', VERCEL_ENV: 'production' };
