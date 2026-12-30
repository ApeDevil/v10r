import type { KnipConfig } from 'knip';

const config: KnipConfig = {
	// Use the real Svelte compiler for accurate import extraction. Its output drops type-only
	// imports (`import type …`, `import { type … }`), so a types.ts consumed only by .svelte
	// files would read as unused; re-append those specifiers as side-effect imports.
	compilers: {
		svelte: async (source: string) => {
			const { compile } = await import('svelte/compiler');
			const typeImports = [...source.matchAll(/^\s*import\s+([^;]*?)\s+from\s+['"]([^'"]+)['"]/gm)]
				.filter(([, clause]) => /^type\s|\btype\s/.test(clause))
				.map(([, , specifier]) => `import '${specifier}';`);
			return [compile(source, {}).js.code, ...typeImports].join('\n');
		},
	},

	// Entry points Knip can't trace.
	// mcp/ = standalone Pattern MCP server, spawned by MCP clients outside the app graph.
	// pattern-library/ = the registry + its schema, read by that server under bare Bun.
	// The scripts/, static/ and tests/ entries are documented manual diagnostics, spawned
	// entrypoints and generated browser scripts that no package.json script names; each one's
	// evidence is in docs/blueprint/code-garden/knip-triage.md. List them one by one: never
	// scripts/**/*, which would hide genuinely orphaned one-off scripts.
	entry: [
		// SvelteKit 3's framework entry points. Knip's SvelteKit plugin (6.3) reads them only from
		// `svelte.config.js`, which SvelteKit 3 removed; it also predates `src/params.ts` and
		// `src/env.ts`, and the `$app/*` modules it would mark as resolved (below).
		'src/routes/**/+{page,server,page.server,error,layout,layout.server}{,@*}.{js,ts,svelte}',
		'src/hooks.{server,client}.ts',
		'src/params.ts',
		'src/env.ts',
		'src/service-worker/index.ts',
		'mcp/*.ts',
		// The generated stdio bundle the container runs (scripts/mcp/build-stdio-bundle.ts).
		'mcp/server.bundle.js',
		// MCP Apps View entries: compiled by scripts/mcp/build-app-views.ts, never imported.
		'src/lib/server/mcp/apps/view/*.ts',
		'pattern-library/*.ts',
		'scripts/architecture/layer-map.ts',
		'scripts/architecture/comprehension-trial.ts',
		'scripts/architecture/engine-equivalence.ts',
		'scripts/asset-production/modeling-bench.ts',
		'scripts/asset-production/modeling-tokens.ts',
		'scripts/asset-production/worker.ts',
		'scripts/cost/billing-units.ts',
		'scripts/cost/bundle-duplicates/split-layout.config.ts',
		'scripts/cost/dependency-footprint/census.ts',
		'scripts/cost/dependency-footprint/compare-object-store.ts',
		'scripts/cost/dependency-footprint/record-client-modules.ts',
		'scripts/cost/historical-reconciliation/run.ts',
		'scripts/cost/workload-cost.ts',
		'scripts/db/changes/poe-stage-8/a2a-audience.preflight.ts',
		'scripts/db/neo4j-reconcile.ts',
		'scripts/db/neo4j-release-check.ts',
		'scripts/db/operator/neon-fence-rehearsal.ts',
		'scripts/db/verify-tx-rollback.ts',
		'scripts/frontend/control-inventory.ts',
		'scripts/local-world/{loopback-only,service-bridge}.ts',
		'scripts/local-world/overlay/src/**/*.{ts,svelte}',
		'scripts/mcp/claude-code-compat/annotated-server.ts',
		'scripts/patterns/agent-context-bench.ts',
		'scripts/patterns/agent-eval.ts',
		'scripts/patterns/browser-repeat.ts',
		'scripts/patterns/composition-replay.ts',
		'scripts/patterns/implementation-accuracy.ts',
		'scripts/patterns/smallest-context.ts',
		'scripts/perf/adaptive-geometry-probe.ts',
		'scripts/perf/adaptive-geometry/{mount-page,picture-report}.ts',
		'scripts/perf/browser-compute.ts',
		'scripts/perf/crawl-cost.ts',
		'scripts/perf/db-explain.ts',
		'scripts/perf/external-comparison/run.ts',
		'scripts/perf/first-load-probe.ts',
		'scripts/perf/glyph-upload-probe.ts',
		'scripts/perf/list-render-probe.ts',
		'scripts/perf/list-render/mount-page.ts',
		'scripts/perf/minimum-page-probe.ts',
		'scripts/perf/minimum-page/toast-{island.ts,page.js}',
		'scripts/perf/motion-work-probe.ts',
		'scripts/perf/motion-work/mount-page.ts',
		'scripts/perf/readiness-probe.ts',
		'scripts/perf/spatial-render-probe.ts',
		'scripts/perf/velo-turn-tap.js',
		'scripts/workspace/folder-access/{probe.ts,page.js}',
		'scripts/workspace/folder-saves/{probe,page}.ts',
		'scripts/workspace/scenario/{probe,loading}.ts',
		'scripts/perf/workspace-indexing-probe.ts',
		'scripts/perf/workspace-indexing/page.ts',
		'scripts/perf/workspace-storage-probe.ts',
		'scripts/perf/workspace-storage/{page,store.worker}.ts',
		'scripts/trends/import-edition.ts',
		'static/showcases/3d/product-browser/experience.js',
		'static/showcases/3d/product-browser/package-browser.js',
		'src/lib/components/tribe/tribe-entry.fixture.ts',
		'tests/browser/mcp-apps-host/host.ts',
		'tests/browser/shared-trip/editor.ts',
		'tests/click-paths/require-build.ts',
		'tests/scouts/scout-browser.ts',
		'tests/workspace-consumer/field-notes.ts',
	],

	// SvelteKit's virtual `$app/*` modules exist only inside Vite; `./$types` is generated into
	// `.svelte-kit/types`, reached through the `rootDirs` of `$app/tsconfig`, which Knip does not follow.
	ignoreUnresolved: ['\\$app/.+', '\\./\\$types'],

	// SvelteKit virtual modules ($types) produce false "unresolved" reports
	ignoreIssues: {
		'scripts/local-world/overlay/**': ['unresolved'],
		'**/+server.ts': ['unresolved'],
		'**/+page.ts': ['unresolved'],
		'**/+page.server.ts': ['unresolved'],
		'**/+layout.ts': ['unresolved'],
		'**/+layout.server.ts': ['unresolved'],
	},

	// Dependencies that Knip can't trace through barrel re-exports or Vite plugins
	ignoreDependencies: [
		'uno.css', // virtual import from UnoCSS Vite plugin
		// Loaded by path from project.inlang/settings.json `modules`
		'@inlang/plugin-message-format',
		'@inlang/plugin-m-function-matcher',
		// Virtual modules of scripts/mcp/build-app-views.ts (embedded-files.d.ts)
		'embed-text',
		'embed-base64',
		// Sub-packages of installed unified/remark/rehype ecosystem
		'vfile',
		'mdast',
		'hast',
		'unist',
		'hast-util-sanitize',
	],

	// Exports consumed within the same file (barrel re-exports, CVA variants)
	ignoreExportsUsedInFile: true,

	includeEntryExports: true,

	// Exclude export/type analysis from default runs — too noisy with Svelte templates.
	// Svelte component `default` exports + multi-client server functions + CVA variant types
	// all produce false positives. Run with `--include exports,types` for deep audits.
	exclude: ['exports', 'types', 'nsExports', 'nsTypes', 'enumMembers', 'duplicates'],
};

export default config;
