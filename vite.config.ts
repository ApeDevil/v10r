import { paraglideVitePlugin } from '@inlang/paraglide-js';
import adapter from '@sveltejs/adapter-vercel';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import UnoCSS from 'unocss/vite';
import { defineConfig } from 'vite';
import inlang from './project.inlang/settings.json' with { type: 'json' };
import { a2uiZodDedupe } from './scripts/build/a2ui-zod-dedupe.ts';
import { compactMessages } from './scripts/build/compact-messages.ts';
import { espeakLanguageSubset } from './scripts/build/espeak-language-subset.ts';
import { offlineDeskFiles } from './scripts/build/offline-desk-files.ts';
import { compileOncePerBuild } from './scripts/build/paraglide-compile-once.ts';
import { buildsForPersistentHost } from './scripts/build/persistent-host-build.ts';
import { thirdPartyLicenses } from './scripts/build/third-party-licenses.ts';
import { SITE_ORIGIN } from './src/lib/experiences/experience-address.ts';
import { provisioningStageFor } from './src/lib/showcases/read-aloud/provisioning-release.ts';
import { PROVISIONED_VOICE_HOSTS, SOURCE_HOST } from './src/lib/showcases/read-aloud/voice-manifest.ts';

const licenses = thirdPartyLicenses();

/**
 * Component modules under `src/lib/components/` (`.svelte`, `.ts`, `.js` — never a
 * `?svelte&type=style` virtual module or a `.css` file).
 *
 * A compiled Svelte component runs code at module scope (`$.delegate(...)`, template
 * factories), so the bundler must assume it has side effects and keeps every component a
 * barrel re-exports, used or not. One `import { Button } from '#lib/components/index.ts'` then
 * shipped the whole primitives layer — culori, bits-ui select and menu, floating-ui —
 * to ~197 of 199 routes. Nothing in this tree registers anything at module scope
 * (registration happens inside functions and effects), so its modules are declared
 * side-effect free: a component is bundled when an export of it is used, and dropped
 * when it is not. Its stylesheet is a separate virtual module and keeps its own flag.
 */
const COMPONENT_MODULE = /\/src\/lib\/components\/[^?]*\.(svelte|ts|js)$/;

/**
 * Paraglide's compiled messages (`src/lib/paraglide/messages.js`, its `_index.js` barrel and one
 * module per message). Each is a pure function definition, but nothing tells the bundler so.
 * Rollup still split them per route. Rolldown assigns a module to a chunk by who imports it, and
 * every page imports the barrel that `export *`s all ~3,260 of them. Left unclassified, they all
 * land in one 215 KB (gz) chunk that every route loads: the median route measured 420 KB instead
 * of 235 KB. Declared side-effect free, each message again ships only with the routes that call it.
 */
const PARAGLIDE_MESSAGE_MODULE = /\/src\/lib\/paraglide\/messages(\.js$|\/)/;

const PARAGLIDE = {
	project: './project.inlang',
	outdir: './src/lib/paraglide',
	strategy: ['url', 'cookie', 'baseLocale'],
} satisfies Parameters<typeof paraglideVitePlugin>[0];

const provisioningStage = provisioningStageFor(process.env.NODE_ENV);

export default defineConfig({
	define: {
		PROVISIONING_STAGE: JSON.stringify(provisioningStage),
		PERSISTENT_HOST_BUILD: JSON.stringify(buildsForPersistentHost(adapter())),
	},
	plugins: [
		a2uiZodDedupe(),
		espeakLanguageSubset('de'),
		UnoCSS(),
		// One compile per production build, not one per environment (scripts/build/paraglide-compile-once.ts).
		...compileOncePerBuild(paraglideVitePlugin(PARAGLIDE), JSON.stringify(PARAGLIDE)),
		compactMessages(inlang.locales),
		sveltekit({
			preprocess: vitePreprocess(),
			// `fra1`: the functions sit next to the database. Neon runs in eu-central-1, and until
			// 2026-09-13 every function ran in Vercel's default `iad1` (measured: `x-vercel-id:
			// fra1::iad1::…`), so each query crossed the Atlantic. Route-level `config` exports
			// merge over these defaults, so the region holds for the AI routes too.
			//
			// `maxDuration: 30`: a function that hangs is stopped and stops billing. Without it a
			// route runs to the platform default (minutes), and most routes export no `config` of
			// their own. The longest work behind a route without one is the name check's 8 s
			// fan-out; routes that need longer say so (AI and streams 60, the external service 90).
			adapter: adapter({ runtime: 'nodejs22.x', regions: ['fra1'], maxDuration: 30 }),

			// SvelteKit's cross-site form check is owned by the app (`crossSiteFormCheck` in
			// hooks.server.ts, rule in #lib/server/security/csrf.ts): the framework's has no
			// per-route exception and refused OAuth token exchanges, which are server-to-server form
			// POSTs without an Origin. The hook applies the same rule to every other route.
			csrf: { trustedOrigins: ['*'] },
			// A file is written before any request exists, so what a prerendered page says about its own
			// origin (the canonical link, the agent card's endpoints) comes from here. Not from an
			// environment variable: the machine that builds a deployment may name a development origin.
			// `static-delivery-routes.ts` refuses a build whose files still name the placeholder.
			paths: { origin: SITE_ORIGIN },
			// Public pages are written as files (#lib/server/http/static-delivery.ts), found by following
			// links from the routes without parameters.
			prerender: {
				// Docs prose links to files of the repository that the site does not serve; those 404 as
				// they do for a reader. Any other failure of a page that should be a file stops the build.
				handleHttpError: ({ status, referrer, message }) => {
					if (status === 404 && referrer !== null) return;
					throw new Error(message);
				},
				// A record nobody links to is not written as a file; the function still renders it.
				handleUnseenRoutes: 'ignore',
				handleMissingId: 'warn',
			},

			// Deploy-accurate app version: powers `updated` polling (update prompts) and
			// the service worker's cache names. Vercel injects the commit SHA at build.
			version: {
				name: process.env.VERCEL_GIT_COMMIT_SHA ?? String(Date.now()),
				pollInterval: 300_000,
			},
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					// The sha256 entry allowlists the theme-flash inline script in app.html
					// (a nonce can't be used: /offline is prerendered — no request, no nonce; and Kit fails
					// the build when app.html contains the nonce placeholder anywhere, even in a comment).
					// If that script's body changes, recompute from the repo root with:
					//   python3 -c "import re,hashlib,base64;b=re.search(r'<script[^>]*>(.*?)</script>',open('src/app.html').read(),re.S).group(1);print('sha256-'+base64.b64encode(hashlib.sha256(b.encode()).digest()).decode())"
					// Dev never enforces CSP, so a stale hash only surfaces in production.
					'script-src': ['self', 'wasm-unsafe-eval', 'sha256-LfGnc3Zc/K5tyJZv6ud97CZAlLSggx0Tp9ZtetN7J0U='],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': [
						'self',
						'data:',
						'blob:',
						'https://*.r2.cloudflarestorage.com',
						'https://basemaps.cartocdn.com',
						'https://avatars.githubusercontent.com',
						// Google OAuth account avatars
						'https://lh3.googleusercontent.com',
					],
					// Vite inlines small fonts as data: URIs; without font-src they fall
					// back to default-src 'self' and get blocked in production.
					'font-src': ['self', 'data:'],
					// maplibre.org serves the US-states GeoJSON behind the /showcases/viz/maps choropleth.
					'connect-src': [
						'self',
						'blob:',
						'https://basemaps.cartocdn.com',
						'https://maplibre.org',
						'https://*.r2.cloudflarestorage.com',
						...[SOURCE_HOST, ...PROVISIONED_VOICE_HOSTS].map((host) => `https://${host}` as const),
					],
					'worker-src': ['self', 'blob:'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self'],
					'frame-ancestors': ['none'],
				},
			},
		}),
		licenses.plugin,
		offlineDeskFiles(),
	],
	ssr: {
		noExternal: ['three'], // Required for Three.js/Threlte SSR compatibility,
	},
	build: {
		rolldownOptions: {
			treeshake: {
				// A rule, not a function: Rolldown pins a module as side-effectful when a function
				// returns `true`, skipping both its package.json `sideEffects` and its own analysis.
				// A module this rule does not match stays unclassified and falls through to both, and
				// plugin-supplied flags still win over it.
				moduleSideEffects: [
					{ test: COMPONENT_MODULE, external: false, sideEffects: false },
					{ test: PARAGLIDE_MESSAGE_MODULE, external: false, sideEffects: false },
				],
			},
		},
	},
	worker: {
		// Vite (8 included) defaults worker bundles to 'iife', which cannot carry `import`
		// statements. Web Workers spawned as ES modules — `new Worker(url, { type:
		// 'module' })` — therefore work in dev (native ESM, no bundling) and break
		// only in the production build. See src/lib/workers/.
		format: 'es',
		plugins: () => [espeakLanguageSubset('de'), licenses.workerPlugin()],
	},
	server: {
		host: '0.0.0.0',
		port: 5173,
		allowedHosts: ['.trycloudflare.com'],
		watch: {
			usePolling: true, // Required for container file watching (volume-mounted FS)
			interval: 1000,
			// Paraglide writes to its outdir during buildStart and re-emits when SSR
			// resolves messages.js — chokidar would otherwise treat those as user
			// edits and fire spurious (ssr) page reload events ~5s after ready.
			// Build output is a polling cost, never an edit: `.vercel/` alone holds ~16k
			// files after a `validate:build`, and under Node every poll is a threadpool
			// stat — with them watched, the dev server saturated libuv and never listened.
			ignored: ['**/src/lib/paraglide/**', '**/.vercel/**', '**/.svelte-kit/output/**'],
		},
		// HMR multiplexed over the main HTTP port (5173). Previously was on a separate
		// port 24678, which in Chrome + Podman port-forwarding caused WebSocket
		// connections to accumulate across hard reloads (Firefox tore them down
		// aggressively, Chrome didn't — freeze after ~3 reloads).
		warmup: {
			clientFiles: ['./src/routes/+layout.svelte', './src/lib/styles/tokens.ts'],
			ssrFiles: ['./src/hooks.server.ts', './src/lib/server/db/index.ts', './src/lib/server/auth/index.ts'],
		},
	},
});
