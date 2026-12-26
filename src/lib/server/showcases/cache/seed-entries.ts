import type { CacheEntry, CacheEntryDetail } from '#lib/server/cache/index.ts';

export type SeedEntry =
	| { key: string; type: 'string'; ttl: number; value: string | number }
	| { key: string; type: 'hash'; ttl: number; value: Record<string, string> }
	| { key: string; type: 'zset'; ttl: number; value: { score: number; member: string }[] }
	| { key: string; type: 'list'; ttl: number; value: string[] };

const NO_EXPIRY = -1;

export const SEED_ENTRIES: readonly SeedEntry[] = [
	{ key: 'showcase:config:site-name', type: 'string', ttl: NO_EXPIRY, value: 'Velociraptor' },
	{ key: 'showcase:config:version', type: 'string', ttl: NO_EXPIRY, value: '0.0.1' },
	{ key: 'showcase:counter:api-calls-today', type: 'string', ttl: NO_EXPIRY, value: 4200 },
	{ key: 'showcase:counter:page-views', type: 'string', ttl: NO_EXPIRY, value: 1500000 },
	{
		key: 'showcase:hash:feature-flags',
		type: 'hash',
		ttl: NO_EXPIRY,
		value: { dark_mode: '1', beta_ui: '0', cache_showcase: '1', graph_viz: '1', ai_chat: '0' },
	},
	{
		key: 'showcase:hash:user-prefs',
		type: 'hash',
		ttl: NO_EXPIRY,
		value: { theme: 'system', language: 'en', page_size: '25', notifications: 'true' },
	},
	{
		key: 'showcase:json:stack-summary',
		type: 'string',
		ttl: NO_EXPIRY,
		value: JSON.stringify({
			runtime: 'Bun',
			framework: 'SvelteKit 3',
			language: 'TypeScript',
			styling: 'UnoCSS',
			database: 'PostgreSQL + Neo4j + Redis',
			storage: 'Cloudflare R2',
		}),
	},
	{
		key: 'showcase:leaderboard:tech-popularity',
		type: 'zset',
		ttl: NO_EXPIRY,
		value: [
			{ score: 95, member: 'Svelte' },
			{ score: 92, member: 'PostgreSQL' },
			{ score: 88, member: 'Bun' },
			{ score: 85, member: 'UnoCSS' },
			{ score: 82, member: 'Drizzle' },
			{ score: 78, member: 'Neo4j' },
			{ score: 75, member: 'Valibot' },
			{ score: 70, member: 'Threlte' },
		],
	},
	{
		key: 'showcase:queue:recent-events',
		type: 'list',
		ttl: NO_EXPIRY,
		value: [
			'user:login {"user":"alice","ts":"2025-01-15T10:30:00Z"}',
			'page:view {"path":"/showcases/db","ts":"2025-01-15T10:31:00Z"}',
			'cache:hit {"key":"config:site-name","ts":"2025-01-15T10:31:05Z"}',
			'api:call {"endpoint":"/api/health","ts":"2025-01-15T10:32:00Z"}',
			'user:logout {"user":"alice","ts":"2025-01-15T10:45:00Z"}',
		],
	},
	{ key: 'showcase:ttl:flash-message', type: 'string', ttl: 30, value: 'Database reseeded successfully.' },
	{ key: 'showcase:ttl:session-token', type: 'string', ttl: 3600, value: 'ses_demo_abc123def456' },
	{ key: 'showcase:ttl:verification-code', type: 'string', ttl: 300, value: 'V10R-8X2K' },
];

/** The seed as a page shows it when Redis does not answer. */
export const SAMPLE_ENTRIES: readonly CacheEntry[] = SEED_ENTRIES.map(({ key, type, ttl }) => ({ key, type, ttl }));

export function sampleEntryDetail(key: string): CacheEntryDetail | null {
	return SEED_ENTRIES.find((entry) => entry.key === key) ?? null;
}
