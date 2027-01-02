/**
 * Every environment variable the app reads, declared once (SvelteKit 3 `src/env.ts`).
 *
 * `$app/env/private` exports exactly what is listed here, nothing else, and SvelteKit validates
 * the values when the server starts. Each one is optional on purpose: the app reads them where
 * they are used and degrades or fails there (a missing Neo4j URI turns the graph showcase off,
 * a missing auth secret stops `auth/index.ts` at import). A variable without a schema would
 * instead abort the whole server at start-up, which is a behaviour change, not a migration.
 *
 * All are dynamic and private: read at runtime on the server, never inlined into a bundle and
 * never sent to the browser. Add a variable here before importing it; the import fails otherwise.
 */
import { defineEnvVars } from '@sveltejs/kit/env';

/** Unset stays `undefined`; the reading module decides what that means. */
const optional = (value: string | undefined) => value;

export const variables = defineEnvVars({
	BETTER_AUTH_SECRET: { schema: optional },
	BETTER_AUTH_URL: { schema: optional },
	GITHUB_CLIENT_ID: { schema: optional },
	GITHUB_CLIENT_SECRET: { schema: optional },
	GOOGLE_CLIENT_ID: { schema: optional },
	GOOGLE_CLIENT_SECRET: { schema: optional },
	TELEGRAM_CLIENT_ID: { schema: optional },
	TELEGRAM_CLIENT_SECRET: { schema: optional },
	ADMIN_USER_ID: { schema: optional },
	ANALYTICS_VISITOR_SALT: { schema: optional },
	ANALYTICS_CONFIRM_SECRET: { schema: optional },
	BLOG_UPLOAD_TICKET_SECRET: { schema: optional },
	PAIRING_SECRET: { schema: optional },
	AG_UI_RESULT_TICKET_SECRET: { schema: optional },
	ACCOUNT_RECOVERY_CODE_SECRET: { schema: optional },
	ENCRYPTION_KEY: { schema: optional },
	ENCRYPTION_KEY_PREVIOUS: { schema: optional },
	ALTCHA_HMAC_KEY: { schema: optional },
	BOT_DETECTION_MODE: { schema: optional },
	NEON_DATABASE_URL_PROD: { schema: optional },
	NEON_API_KEY: { schema: optional },
	NEON_PROJECT_ID: { schema: optional },
	NEON_DEV_BRANCH_ID: { schema: optional },
	NEON_PARENT_BRANCH_ID: { schema: optional },
	NEO4J_URI: { schema: optional },
	NEO4J_USERNAME: { schema: optional },
	NEO4J_PASSWORD: { schema: optional },
	NEO4J_DATABASE: { schema: optional },
	UPSTASH_REDIS_REST_URL: { schema: optional },
	UPSTASH_REDIS_REST_TOKEN: { schema: optional },
	UPSTASH_MGMT_API_KEY: { schema: optional },
	UPSTASH_EMAIL: { schema: optional },
	UPSTASH_DB_ID: { schema: optional },
	R2_ACCOUNT_ID: { schema: optional },
	R2_ACCESS_KEY_ID: { schema: optional },
	R2_SECRET_ACCESS_KEY: { schema: optional },
	R2_BUCKET_NAME: { schema: optional },
	CLOUDFLARE_ANALYTICS_TOKEN: { schema: optional },
	TRANSCRIPTION_CLOUDFLARE_ACCOUNT_ID: { schema: optional },
	TRANSCRIPTION_CLOUDFLARE_TOKEN: { schema: optional },
	TRANSCRIPTION_CLOUDFLARE_PLAN: { schema: optional },
	RESEND_API_KEY: { schema: optional },
	RESEND_FROM_EMAIL: { schema: optional },
	TELEGRAM_BOT_TOKEN: { schema: optional },
	TELEGRAM_BOT_USERNAME: { schema: optional },
	TELEGRAM_WEBHOOK_SECRET: { schema: optional },
	DISCORD_BOT_TOKEN: { schema: optional },
	DISCORD_CLIENT_ID: { schema: optional },
	DISCORD_CLIENT_SECRET: { schema: optional },
	DISCORD_INVITE_URL: { schema: optional },
	VAPID_PUBLIC_KEY: { schema: optional },
	VAPID_PRIVATE_KEY: { schema: optional },
	VAPID_SUBJECT: { schema: optional },
	// A2A delegation: the operator's peer list (JSON; a2a/delegation-directory.ts). Peer
	// credentials are `A2A_PEER_SECRET_*` references, read by name where they are used.
	A2A_DELEGATION_PEERS: { schema: optional },
	MCP_ADMIN_TOKEN: { schema: optional },
	MCP_PRIVATE_TOKEN: { schema: optional },
	MCP_ALLOWED_ORIGINS: { schema: optional },
	MCP_SELF_TRAFFIC_TOKEN: { schema: optional },
	MCP_TELEMETRY_SALT: { schema: optional },
	MCP_PATTERNS_SURFACE: { schema: optional },
	OAUTH_ISSUANCE_CONTROLS: { schema: optional },
	// Portable experiences (experimental): `off` withdraws the experiences MCP, its state and
	// picture routes, discovery entries and site tools at once (`#lib/server/experiences/`).
	EXPERIENCES_SURFACE: { schema: optional },
	// Stripe Sandbox payments (development only, `#lib/server/payments/stripe-sandbox.ts`): off unless
	// PAYMENTS_SURFACE is `stripe-sandbox`, never in production, only on the approved custom environment
	// and origin, with test keys and a positively identified sandbox database.
	PAYMENTS_SURFACE: { schema: optional },
	PAYMENTS_SANDBOX_DEPLOYMENT: { schema: optional },
	PAYMENTS_SANDBOX_ORIGIN: { schema: optional },
	STRIPE_SANDBOX_SECRET_KEY: { schema: optional },
	STRIPE_SANDBOX_WEBHOOK_SECRET: { schema: optional },
	PAYMENTS_SANDBOX_DATABASE_URL: { schema: optional },
	PAYMENTS_SANDBOX_NEON_ENDPOINT: { schema: optional },
	PAYMENTS_SANDBOX_DATABASE_NAME: { schema: optional },
	PAYMENTS_SANDBOX_DATABASE_ROLE: { schema: optional },
	CRON_SECRET: { schema: optional },
	CRAWLER_CENSUS_TOKEN: { schema: optional },
	CRAWLER_CENSUS_TEAM_ID: { schema: optional },
	JOBS_DEV_ENABLED: { schema: optional },
	JOB_INTERVAL_MS: { schema: optional },
	DELIVERY_INTERVAL_MS: { schema: optional },
	DBOPS_AUTO_REFRESH_ENABLED: { schema: optional },
	ANALYTICS_DEV_TRACKING: { schema: optional },
	EXTERNAL_SERVICE_LOCAL_URL: { schema: optional },
	EXTERNAL_SERVICE_LOCAL_TOKEN: { schema: optional },
	EXTERNAL_SERVICE_REMOTE_URL: { schema: optional },
	EXTERNAL_SERVICE_REMOTE_TOKEN: { schema: optional },
	EXTERNAL_SERVICE_REMOTE_AUDIENCE: { schema: optional },
	// Platform identity (set by the host, never by hand)
	NODE_ENV: { schema: optional },
	VERCEL: { schema: optional },
	VERCEL_ENV: { schema: optional },
	VERCEL_PROJECT_ID: { schema: optional },
	VERCEL_TARGET_ENV: { schema: optional },
	VERCEL_PROJECT_PRODUCTION_URL: { schema: optional },
	VERCEL_GIT_COMMIT_SHA: { schema: optional },
	FLY_APP_NAME: { schema: optional },
	RAILWAY_ENVIRONMENT: { schema: optional },
});
