import { sveltekit } from '@sveltejs/kit/vite';
import { configDefaults, defineConfig } from 'vitest/config';
import { a2uiZodDedupe } from './scripts/build/a2ui-zod-dedupe.ts';
import { withoutInheritedEnv } from './src/lib/server/test/inherited-env.ts';
import { LaneReporter } from './src/lib/server/test/lane-reporter.ts';

/**
 * Two lanes, because they have nothing in common but the runner.
 *
 * `unit` is pure computation and keeps vitest's 5s default: a test there that needs
 * longer is a database test that forgot its `.pglite.` suffix, and the timeout is the
 * second detector behind the naming gate (`naming.gate.test.ts`).
 *
 * `db` restores a PGlite datadir snapshot per file — see `test/pglite-schema.setup.ts`
 * for why a snapshot rather than a rebuild, with the measurements.
 */
const PGLITE = 'src/**/*.pglite.test.ts';
/**
 * `neo4j` rehearses real Cypher against a disposable local Neo4j (`bun run test:neo4j`, see
 * `docs/blueprint/architecture/pattern-ontology-engineering/neo4j-reconciliation.md`). It is a
 * lane of its own, never part of `validate`: it needs a running instance, and its tests refuse
 * any non-local one.
 */
const NEO4J = 'src/**/*.neo4j.test.ts';
const REDIS = 'src/**/*.redis.test.ts';
const POSTGRES = 'src/**/*.postgres.test.ts';

const OPTIONAL_LANES = [
	{ name: 'neo4j', files: NEO4J, command: 'bun run test:neo4j' },
	{ name: 'redis', files: REDIS, command: 'bun run test:redis' },
	{ name: 'postgres', files: POSTGRES, command: 'bun run test:postgres' },
];
const requestedLanes = OPTIONAL_LANES.map(({ name }) => name).filter(
	(name) => process.env[`V10R_${name.toUpperCase()}_LANE`],
);

const shared = {
	environment: 'node' as const,
	globals: true,
	setupFiles: ['src/lib/server/test/vitest.setup.ts'],
	passWithNoTests: true,
};

export default defineConfig({
	test: {
		// The evidence reporter records what the runner knows (suite paths, `.fails`, module and hook
		// errors, the lane) for the verification ledger, from this same run: the suite never runs twice.
		reporters: ['default', './scripts/patterns/evidence-reporter.ts', new LaneReporter(OPTIONAL_LANES, requestedLanes)],
		projects: [
			{
				// The zod resolution the app build uses, so web_core is tested as it ships.
				plugins: [withoutInheritedEnv(), a2uiZodDedupe(), sveltekit()],
				define: { PROVISIONING_STAGE: JSON.stringify('public') },
				test: {
					...shared,
					name: 'unit',
					// Inlined so its imports go through the resolver above instead of Node's.
					server: { deps: { inline: [/\/node_modules\/@a2ui\/web_core\//] } },
					// Starter folders zip their stylesheets as text; vitest empties CSS it does not process.
					css: { include: [/\/content\/workflows\//] },
					include: [
						'src/**/*.test.ts',
						'pattern-library/**/*.test.ts',
						'scripts/agentic/**/*.test.ts',
						'scripts/ship/**/*.test.ts',
						'scripts/build/**/*.test.ts',
						'scripts/pwa/**/*.test.ts',
						'scripts/db/**/*.test.ts',
						'scripts/cost/**/*.test.ts',
						'scripts/afs/**/*.test.ts',
						'scripts/perf/**/*.test.ts',
						'scripts/local-world/**/*.test.ts',
						'scripts/open-source/**/*.test.ts',
						'scripts/crossings/**/*.test.ts',
						'tests/crowd/**/*.test.ts',
						'tests/scouts/**/*.test.ts',
					],
					// `exclude` REPLACES vitest's defaults — spread them back or node_modules is scanned.
					exclude: [...configDefaults.exclude, PGLITE, NEO4J, REDIS, POSTGRES],
				},
			},
			{
				plugins: [withoutInheritedEnv(), sveltekit()],
				test: {
					...shared,
					name: 'db',
					include: [PGLITE],
					globalSetup: ['src/lib/server/test/pglite-schema.setup.ts'],
					// Restoring a snapshot is ~294ms, but the pool still competes for CPU. Kept
					// generous, and deliberately equal: raising only `testTimeout` leaves hooks on
					// the 10s default, and the identical `createTestDb()` call then passes inside
					// `it()` and times out inside `beforeAll()`.
					testTimeout: 30_000,
					hookTimeout: 30_000,
				},
			},
			...(requestedLanes.includes('neo4j')
				? [
						{
							plugins: [withoutInheritedEnv(), sveltekit()],
							test: { ...shared, name: 'neo4j', include: [NEO4J], testTimeout: 30_000, fileParallelism: false },
						},
					]
				: []),
			...(requestedLanes.includes('redis')
				? [
						{
							plugins: [withoutInheritedEnv(), sveltekit()],
							test: { ...shared, name: 'redis', include: [REDIS], testTimeout: 30_000, hookTimeout: 60_000 },
						},
					]
				: []),
			...(requestedLanes.includes('postgres')
				? [
						{
							plugins: [withoutInheritedEnv(), sveltekit()],
							test: { ...shared, name: 'postgres', include: [POSTGRES], testTimeout: 30_000, hookTimeout: 60_000 },
						},
					]
				: []),
		],
	},
});
