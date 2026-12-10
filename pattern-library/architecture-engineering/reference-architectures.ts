/**
 * Reference architectures: six comparable architecture profiles, from a minimal static site to
 * a distributed multi-region platform, each an ordinary `ArchitectureModel` built with the model
 * operations (so Studio, the checks, the comparison and the MCP tools read it unchanged) plus
 * what a model cannot say on its own: which components run in v10r today, the work one reading
 * session puts on it, its standing capacity, the quotas it meets, its cost units, how it fails
 * and the assumptions behind every number.
 *
 * They are **alternatives, not maturity ranks**. Order is by how much standing infrastructure
 * the profile keeps, nothing more: a high-traffic static site never needs to become a platform,
 * and every profile has a counterexample where a simpler one serves the same workload better.
 * Only `v10r-hybrid` is current Velociraptor; every other profile is illustrative.
 *
 * Numbers carry a `CapacityEvidenceKind`. The reading session (one cold load and three
 * client-side navigations, four page reads: #84's session) is the equivalent useful workload all
 * six can serve; a profile's extra capabilities (writes, sign-in, long jobs) are listed, not
 * priced into it. Money is never computed here: `#lib/ced/reference-architecture-cost.ts`
 * prices `sessionWork` with the one Cost-Efficient Design engine.
 *
 * Design record: `docs/blueprint/architecture-engineering/reference-architectures.md`.
 */
import type { ArchitectureModel } from './architecture-model.ts';
import type { CapacityEvidenceKind, ProviderAllowanceId } from './capacity-evidence.ts';
import { compareArchitectures } from './compare.ts';
import type { FindingCode } from './findings.ts';
import {
	addConnection,
	addNode,
	createArchitectureModel,
	type ModelOperation,
	type NewConnection,
	type NewNode,
	updateNode,
} from './model-operations.ts';

export const REFERENCE_ARCHITECTURE_IDS = [
	'minimal-static',
	'browser-interactive',
	'full-stack',
	'v10r-hybrid',
	'independently-scaled',
	'multi-region',
] as const;
export type ReferenceArchitectureId = (typeof REFERENCE_ARCHITECTURE_IDS)[number];

/**
 * Whether v10r production runs a component of this kind in this role today (`deployed`), or the
 * component exists only in the model (`hypothetical`). For profiles other than `v10r-hybrid` a
 * deployed component is one v10r runs elsewhere (a file on its CDN, a showcase worker); the
 * profile as a whole is still illustrative.
 */
export type ComponentRealization = 'deployed' | 'hypothetical';

/** The work one reading session (four page reads) puts on the architecture, averaged. */
export interface SessionWork {
	/** Requests the CDN answers from files. */
	fileRequests: number;
	/** KB of those files, compressed as sent. */
	fileKb: number;
	/** Serverless function runs. */
	invocations: number;
	/** CPU time of those runs, ms. */
	functionCpuMs: number;
	/** KB the functions send (origin transfer). */
	functionKb: number;
	/** CPU time on always-on hosts, ms (not a serverless line: the host is standing capacity). */
	hostCpuMs: number;
	/** Queries that reach a relational database. */
	databaseQueries: number;
	/** Commands to a cache or limiter store. */
	cacheCommands: number;
	/** KB copied between regions. */
	replicationKb: number;
	basis: CapacityEvidenceKind;
	note: string;
}

/**
 * The work of one unit of a workload class other than reading, in the session-work counters
 * (one write action, one agent tool call, one crawler fetch), and whether the unit's useful
 * outcome needs the relational database: a query that only records telemetry does not.
 */
export interface ClassWorkEntry {
	work: SessionWork;
	needsDatabase: boolean;
}

/**
 * The workload classes beyond reading a profile can serve. `null` means it cannot: a static site
 * has nowhere to write, so writes offered to it are unsupported, never served.
 */
export interface ClassWork {
	/** Whether a reading session's useful outcome needs the database (false when its queries are telemetry). */
	readingNeedsDatabase: boolean;
	write: ClassWorkEntry | null;
	agentCall: ClassWorkEntry | null;
	crawlerFetch: ClassWorkEntry;
	/**
	 * Share (0–1) of the reading and crawler server work (function runs and CPU, host CPU, queries)
	 * that is the same for every reader, so a shared edge cache could answer it. 0 when that work is
	 * per-reader or a write (v10r's landing ping), or when public pages are files already.
	 */
	cacheableShare: number;
}

/** What runs whether or not anyone visits. */
export interface StandingCapacity {
	regions: number;
	/** Always-on application hosts per region (0 for serverless or files only). */
	hostsPerRegion: number;
	database: 'none' | 'scale-to-zero' | 'always-on';
	/** Database computes per region (primary + replicas). */
	databaseComputesPerRegion: number;
	/** CU of each always-on database compute. */
	databaseCu: number;
	/** Queries a day that reach the database with no visitor (crons, telemetry, health checks). */
	backgroundQueriesPerDay: number;
	basis: CapacityEvidenceKind;
	note: string;
}

export interface FailureBehaviour {
	/** The failing part or condition. */
	when: string;
	/** What readers see. */
	effect: string;
}

/** A finding the checks raise that the profile keeps on purpose, and why. */
export interface AcceptedFinding {
	code: FindingCode;
	/** The finding's subject, `nodes/<id>` or `connections/<id>`. */
	subject: string;
	reason: string;
}

export interface ReferenceArchitecture {
	id: ReferenceArchitectureId;
	title: string;
	/** True only for the profile that is current Velociraptor. */
	current: boolean;
	model: ArchitectureModel;
	realization: Record<string, ComponentRealization>;
	/** Flows, in words: what a request does, where data lives and moves, where computation runs. */
	flows: { request: string; data: string; compute: string };
	/** Workloads it serves well. */
	fits: string[];
	/** Workloads it serves badly or not at all. */
	misfits: string[];
	/** Capabilities beyond reading (writes, sign-in, long jobs, offline). */
	capabilities: string[];
	sessionWork: SessionWork;
	/** The other workload classes, per unit; read by the scale evaluation (`#lib/scalability/`). */
	classWork: ClassWork;
	standing: StandingCapacity;
	/** Provider allowances the profile meets when hosted the way v10r is. */
	allowances: ProviderAllowanceId[];
	/**
	 * Every unit its cost grows by. Priced units are the CED engine's (`invocations`,
	 * `activeCpuHours`, `cdnRequests`, `dataTransferGb`, `originTransferGb`); the rest have no
	 * price in the dated list and are counted, not priced.
	 */
	costUnits: CostUnit[];
	failures: FailureBehaviour[];
	acceptedFindings: AcceptedFinding[];
	assumptions: string[];
}

export const PRICED_COST_UNITS = [
	'invocations',
	'activeCpuHours',
	'cdnRequests',
	'dataTransferGb',
	'originTransferGb',
] as const;
export const UNPRICED_COST_UNITS = [
	'hostHours',
	'databaseComputeHours',
	'cacheCommands',
	'interRegionTransferGb',
	'deviceCpu',
	'operatorHours',
] as const;
export type CostUnit = (typeof PRICED_COST_UNITS)[number] | (typeof UNPRICED_COST_UNITS)[number];

// ——— building ———

type Step = (model: ArchitectureModel) => ModelOperation;

function build(id: string, name: string, description: string, steps: Step[]): ArchitectureModel {
	const start = { ...createArchitectureModel(id, name), description };
	return steps.reduce((current, step) => {
		const result = step(current);
		if (!result.ok) throw new Error(`reference architecture ${id}: refused (${result.refusal})`);
		return result.model;
	}, start);
}

const node =
	(input: NewNode): Step =>
	(m) =>
		addNode(m, input);
const link =
	(input: NewConnection): Step =>
	(m) =>
		addConnection(m, input);
const into =
	(nodeId: string, zone: string): Step =>
	(m) =>
		updateNode(m, nodeId, { zone });
const zone =
	(id: string, label: string, kind: ArchitectureModel['zones'][number]['kind']): Step =>
	(m) => ({ ok: true, model: { ...m, zones: [...m.zones, { id, label, kind }] } });

const browser = (): Step =>
	node({ id: 'browser', kind: 'browser-app', label: 'Browser', responsibilities: ['Render pages'] });
const files = (label = 'CDN + static files') =>
	node({
		id: 'files',
		kind: 'object-storage',
		label,
		responsibilities: ['Serve files written at build time from the edge'],
		decisions: ['compute-placement'],
		patterns: ['static-delivery', 'asset-delivery-pipeline'],
	});
const readFiles = (): Step =>
	link({
		id: 'browser-reads-files',
		from: 'browser',
		to: 'files',
		protocol: 'http-rest',
		data_flow: 'HTML, Markdown, scripts, styles, images',
		authenticated: 'no',
		failure_handling: 'retry',
	});
const PUBLIC_FILES: AcceptedFinding = {
	code: 'boundary.unauthenticated',
	subject: 'connections/browser-reads-files',
	reason: 'Public, read-only files: anyone may read them by design; nothing behind the boundary is writable.',
};

// ——— the six profiles ———

/** Session-work counters with every count not named at zero. */
function unitWork(
	counts: Partial<Omit<SessionWork, 'basis' | 'note'>>,
	basis: CapacityEvidenceKind,
	note: string,
): SessionWork {
	return {
		fileRequests: 0,
		fileKb: 0,
		invocations: 0,
		functionCpuMs: 0,
		functionKb: 0,
		hostCpuMs: 0,
		databaseQueries: 0,
		cacheCommands: 0,
		replicationKb: 0,
		...counts,
		basis,
		note,
	};
}

/** A crawler fetching one public page that is a file: the document only, no assets, no script run. */
const fileDocumentFetch = (kb: number, note: string): ClassWorkEntry => ({
	work: unitWork({ fileRequests: 1, fileKb: kb }, 'modelled', note),
	needsDatabase: false,
});

function minimalStatic(): ReferenceArchitecture {
	const model = build(
		'minimal-static',
		'Minimal static',
		'Every page is a file built ahead of time and served by a CDN. No server code runs per request.',
		[browser(), files(), readFiles()],
	);
	return {
		id: 'minimal-static',
		title: 'Minimal static',
		current: false,
		model,
		realization: { browser: 'deployed', files: 'deployed' },
		flows: {
			request: 'Browser → CDN edge → file. A miss at the edge fetches the file once from the origin store.',
			data: 'Content lives in the repository and the build output; the reader keeps nothing.',
			compute: 'At build time only; the browser renders HTML and CSS.',
		},
		fits: [
			'Documentation, marketing, blogs, reference material: the same content for every reader.',
			'Unpredictable or very large read traffic: the CDN absorbs it with no server to saturate.',
		],
		misfits: ['Per-reader data, sign-in, writes, search over private data.', 'Content that changes every few minutes.'],
		capabilities: ['Read'],
		classWork: {
			readingNeedsDatabase: false,
			write: null,
			agentCall: null,
			crawlerFetch: fileDocumentFetch(25, 'One 25 KB document from the CDN.'),
			cacheableShare: 0,
		},
		sessionWork: {
			fileRequests: 8,
			fileKb: 300,
			invocations: 0,
			functionCpuMs: 0,
			functionKb: 0,
			hostCpuMs: 0,
			databaseQueries: 0,
			cacheCommands: 0,
			replicationKb: 0,
			basis: 'modelled',
			note: 'Four 25 KB documents plus four shared assets (200 KB) on the first load; illustrative, not a measured site.',
		},
		standing: {
			regions: 1,
			hostsPerRegion: 0,
			database: 'none',
			databaseComputesPerRegion: 0,
			databaseCu: 0,
			backgroundQueriesPerDay: 0,
			basis: 'modelled',
			note: 'Nothing runs between builds.',
		},
		allowances: ['vercel-cdn-requests', 'vercel-transfer'],
		costUnits: ['cdnRequests', 'dataTransferGb', 'operatorHours'],
		failures: [
			{ when: 'Origin store unavailable', effect: 'Edge caches keep serving what they hold; new files miss.' },
			{ when: 'CDN outage', effect: 'The site is down; there is nothing else to fail over to.' },
			{ when: 'Traffic spike', effect: 'No saturation point in the design; cost grows with requests and bytes.' },
		],
		acceptedFindings: [PUBLIC_FILES],
		assumptions: [
			'Hosted on the same CDN and price list as v10r, so the comparison isolates the design.',
			'Browsers cache shared assets after the first page.',
		],
	};
}

function browserInteractive(): ReferenceArchitecture {
	const model = build(
		'browser-interactive',
		'Browser-interactive',
		'Static files plus computation on the reader’s device: a client application, a worker, optionally a wasm kernel. Still no server per request.',
		[
			browser(),
			files(),
			readFiles(),
			node({
				id: 'compute-worker',
				kind: 'browser-worker',
				label: 'Computation worker',
				responsibilities: ['Heavy computation off the main thread'],
				traits: { cpu_intensive: true },
				decisions: ['compute-placement', 'compute-acceleration'],
			}),
			node({
				id: 'kernel',
				kind: 'wasm-module',
				label: 'Wasm kernel',
				placement: 'browser-worker',
				responsibilities: ['Numeric kernel'],
				traits: { cpu_intensive: true, distinct_runtime: true },
				decisions: ['compute-runtime'],
			}),
			link({
				id: 'browser-to-worker',
				from: 'browser',
				to: 'compute-worker',
				protocol: 'post-message',
				data_flow: 'inputs in, results out (transferred)',
			}),
			link({
				id: 'worker-to-kernel',
				from: 'compute-worker',
				to: 'kernel',
				protocol: 'wasm-call',
				data_flow: 'typed arrays',
			}),
		],
	);
	return {
		id: 'browser-interactive',
		title: 'Browser-interactive',
		current: false,
		model,
		realization: { browser: 'deployed', files: 'deployed', 'compute-worker': 'deployed', kernel: 'deployed' },
		flows: {
			request: 'Browser → CDN for the application and data files; interaction never leaves the device.',
			data: 'Published data as files; the reader’s own state in the browser (local storage, IndexedDB).',
			compute: 'On the device: main thread for UI, a worker (and wasm) for heavy work.',
		},
		fits: [
			'Calculators, configurators, visualisations, 3D viewers, offline tools.',
			'Interaction whose cost should scale with readers’ devices, not with servers.',
		],
		misfits: [
			'Shared mutable data, secrets, authorization decisions.',
			'Low-end devices for heavy work; data too large to download.',
		],
		capabilities: ['Read', 'Interact on the device', 'Work offline (with a service worker)'],
		classWork: {
			readingNeedsDatabase: false,
			write: null,
			agentCall: null,
			crawlerFetch: fileDocumentFetch(
				10,
				'The 10 KB application shell; a crawler that runs no script sees little content.',
			),
			cacheableShare: 0,
		},
		sessionWork: {
			fileRequests: 24,
			fileKb: 600,
			invocations: 0,
			functionCpuMs: 0,
			functionKb: 0,
			hostCpuMs: 0,
			databaseQueries: 0,
			cacheCommands: 0,
			replicationKb: 0,
			basis: 'modelled',
			note: 'Application shell and about twenty chunks on the first load, three data files for navigations; illustrative.',
		},
		standing: {
			regions: 1,
			hostsPerRegion: 0,
			database: 'none',
			databaseComputesPerRegion: 0,
			databaseCu: 0,
			backgroundQueriesPerDay: 0,
			basis: 'modelled',
			note: 'Nothing runs between builds.',
		},
		allowances: ['vercel-cdn-requests', 'vercel-transfer'],
		costUnits: ['cdnRequests', 'dataTransferGb', 'deviceCpu', 'operatorHours'],
		failures: [
			{ when: 'CDN outage', effect: 'The site is down unless a service worker cached it.' },
			{ when: 'Slow or old device', effect: 'Interaction degrades for that reader only; others are unaffected.' },
			{ when: 'No WebGL or wasm', effect: 'The fallback (SVG, plain JavaScript) must exist or the feature is gone.' },
		],
		acceptedFindings: [PUBLIC_FILES],
		assumptions: [
			'The reader’s device CPU is free to the operator and not priced; it is not free to the reader.',
			'Bundle size is governed by a performance budget.',
		],
	};
}

function fullStack(): ReferenceArchitecture {
	const model = build(
		'full-stack',
		'Full-stack, render per request',
		'A conventional full-stack application: every page rendered by a server function that reads a database. Assets are files.',
		[
			browser(),
			files('CDN + assets'),
			readFiles(),
			node({
				id: 'app',
				kind: 'app-server',
				label: 'Server functions (render every page)',
				responsibilities: ['Render pages', 'API', 'Authentication and business rules'],
				traits: { holds_secrets: true },
				decisions: ['compute-placement', 'deployment-shape'],
			}),
			node({
				id: 'database',
				kind: 'relational-db',
				label: 'Postgres (scale-to-zero)',
				responsibilities: ['Authoritative data'],
				decisions: ['data-store'],
			}),
			link({
				id: 'browser-to-app',
				from: 'browser',
				to: 'app',
				protocol: 'http-rest',
				data_flow: 'page and API requests',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'app-to-database',
				from: 'app',
				to: 'database',
				protocol: 'sql',
				data_flow: 'queries and writes',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
		],
	);
	return {
		id: 'full-stack',
		title: 'Full-stack, render per request',
		current: false,
		model,
		realization: { browser: 'deployed', files: 'deployed', app: 'deployed', database: 'deployed' },
		flows: {
			request: 'Browser → server function → database → rendered page. Assets from the CDN.',
			data: 'One relational database is the source of truth.',
			compute: 'A render per page view on the server; the browser hydrates.',
		},
		fits: ['Applications where most pages depend on the reader (dashboards, accounts, admin).'],
		misfits: [
			'Public pages that are the same for every reader: each view pays a render and wakes the database.',
			'Traffic the operator does not control (crawlers): spend follows the crawler.',
		],
		capabilities: ['Read', 'Write', 'Sign in', 'Per-reader pages'],
		classWork: {
			readingNeedsDatabase: true,
			write: {
				work: unitWork(
					{ invocations: 1, functionCpuMs: 40, functionKb: 2, databaseQueries: 3 },
					'modelled',
					'A form post: one function run (40 ms) with a read, a write and a session check.',
				),
				needsDatabase: true,
			},
			agentCall: null,
			crawlerFetch: {
				work: unitWork(
					{ invocations: 1, functionCpuMs: 90, functionKb: 25, databaseQueries: 1 },
					'modelled',
					'One render of the document (90 ms, 25 KB, one query), as for a reader.',
				),
				needsDatabase: true,
			},
			cacheableShare: 0.75,
		},
		sessionWork: {
			fileRequests: 10,
			fileKb: 400,
			invocations: 4,
			functionCpuMs: 360,
			functionKb: 100,
			hostCpuMs: 0,
			databaseQueries: 4,
			cacheCommands: 0,
			replicationKb: 0,
			basis: 'modelled',
			note: 'Four renders of 90 ms and 25 KB (the CED lab default page), one query each; assets as files.',
		},
		standing: {
			regions: 1,
			hostsPerRegion: 0,
			database: 'scale-to-zero',
			databaseComputesPerRegion: 1,
			databaseCu: 0.25,
			backgroundQueriesPerDay: 0,
			basis: 'modelled',
			note: 'No crons or telemetry assumed: every database wake comes from a visitor.',
		},
		allowances: [
			'vercel-cdn-requests',
			'vercel-transfer',
			'vercel-usage-credit',
			'neon-free-compute',
			'neon-free-storage',
		],
		costUnits: [
			'invocations',
			'activeCpuHours',
			'cdnRequests',
			'dataTransferGb',
			'originTransferGb',
			'databaseComputeHours',
			'operatorHours',
		],
		failures: [
			{ when: 'Database suspended or down', effect: 'Every page fails, public ones included.' },
			{ when: 'Function cold start', effect: 'The first view after idle is slower (#75: 10–40× a warm render).' },
			{ when: 'Crawl or attack', effect: 'Renders and database wakes grow with requests; no saturation, only spend.' },
		],
		acceptedFindings: [PUBLIC_FILES],
		assumptions: ['Same host and database plans as v10r, so differences come from the design.'],
	};
}

function v10rHybrid(): ReferenceArchitecture {
	const model = build(
		'v10r-hybrid',
		'Current Velociraptor (hybrid)',
		'Static-first public pages, bounded serverless renders for request state, a scale-to-zero database and managed free-tier services. Observed and measured in #84.',
		[
			browser(),
			files('Vercel CDN + static files'),
			readFiles(),
			node({
				id: 'compute-worker',
				kind: 'browser-worker',
				label: 'Browser workers (showcases)',
				responsibilities: ['Off-main-thread computation in showcases'],
				traits: { cpu_intensive: true },
				decisions: ['compute-placement'],
			}),
			node({
				id: 'app',
				kind: 'app-server',
				label: 'SvelteKit functions (Vercel fra1)',
				responsibilities: [
					'Declared dynamic pages within render budgets',
					'API, MCP, authentication',
					'Refuse over-budget work cheaply',
				],
				traits: { holds_secrets: true },
				decisions: ['compute-placement', 'deployment-shape'],
				patterns: ['multi-client-core', 'rate-limiting', 'bounded-address-space'],
			}),
			node({
				id: 'jobs',
				kind: 'background-worker',
				label: 'Vercel cron + outbox jobs',
				responsibilities: ['Two daily crons', 'Notification outbox'],
				decisions: ['interaction-style'],
			}),
			node({
				id: 'database',
				kind: 'relational-db',
				label: 'Postgres (Neon Free, scale-to-zero)',
				responsibilities: ['Accounts, content, analytics, telemetry'],
				decisions: ['data-store'],
			}),
			node({
				id: 'limits',
				kind: 'cache',
				label: 'Redis (Upstash Free)',
				responsibilities: ['Shared rate limits', 'Bot-hit buffer'],
				patterns: ['rate-limiting', 'hierarchical-cache'],
			}),
			node({
				id: 'graph',
				kind: 'graph-db',
				label: 'Neo4j (Aura Free)',
				responsibilities: ['Retrieval knowledge graph'],
			}),
			node({
				id: 'uploads',
				kind: 'object-storage',
				label: 'Object storage (Cloudflare R2)',
				responsibilities: ['Uploads'],
			}),
			node({
				id: 'ai',
				kind: 'external-service',
				label: 'AI providers (free tiers)',
				responsibilities: ['Chat and embeddings within token budgets'],
				patterns: ['resilience-policy', 'ai-token-budget'],
			}),
			node({
				id: 'runtime-lab',
				kind: 'compute-service',
				label: 'Runtime lab (Render Free)',
				responsibilities: ['External-service showcase'],
				traits: { distinct_runtime: true },
				decisions: ['deployment-shape'],
			}),
			link({
				id: 'browser-to-worker',
				from: 'browser',
				to: 'compute-worker',
				protocol: 'post-message',
				data_flow: 'inputs in, results out',
			}),
			link({
				id: 'browser-to-app',
				from: 'browser',
				to: 'app',
				protocol: 'http-rest',
				data_flow: 'dynamic pages, API, MCP, landing ping',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'app-to-database',
				from: 'app',
				to: 'database',
				protocol: 'sql',
				data_flow: 'reads, writes, page-view and telemetry rows',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'jobs-to-database',
				from: 'jobs',
				to: 'database',
				protocol: 'database-outbox',
				data_flow: 'claims job rows',
				authenticated: 'yes',
				failure_handling: 'queue-redelivery',
			}),
			link({
				id: 'app-to-limits',
				from: 'app',
				to: 'limits',
				protocol: 'cache-protocol',
				data_flow: 'limiter counters',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'app-to-graph',
				from: 'app',
				to: 'graph',
				protocol: 'cypher',
				data_flow: 'graph reads and writes',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'app-to-uploads',
				from: 'app',
				to: 'uploads',
				protocol: 'object-storage-api',
				data_flow: 'upload objects',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'app-to-ai',
				from: 'app',
				to: 'ai',
				protocol: 'http-rest',
				data_flow: 'prompts and completions',
				authenticated: 'yes',
				failure_handling: 'timeout-and-retry',
			}),
			link({
				id: 'app-to-runtime-lab',
				from: 'app',
				to: 'runtime-lab',
				protocol: 'http-rest',
				data_flow: 'showcase requests',
				authenticated: 'yes',
				failure_handling: 'timeout-and-retry',
			}),
		],
	);
	const realization: Record<string, ComponentRealization> = Object.fromEntries(
		model.nodes.map((entry) => [entry.id, 'deployed' as const]),
	);
	return {
		id: 'v10r-hybrid',
		title: 'Current Velociraptor (hybrid)',
		current: true,
		model,
		realization,
		flows: {
			request:
				'Most requests: browser → CDN file. Request state: browser → function within a render budget, else a redirect to the file or a cheap refusal.',
			data: 'Postgres for accounts, content and telemetry; Redis for shared limits; Neo4j for the retrieval graph; R2 for uploads.',
			compute:
				'Build time for public pages; bounded serverless renders; the device for showcases and 3D; free-tier AI providers.',
		},
		fits: [
			'Mostly public reading with some per-reader and agent features, at small and unpredictable demand.',
			'A solo operator: no host to patch, no fleet to watch.',
		],
		misfits: [
			'Sustained database traffic: a scale-to-zero quota counted in awake hours is spent by duty cycle, not by load.',
			'Jobs longer than a function may run.',
		],
		capabilities: ['Read', 'Write', 'Sign in', 'Agents (MCP)', 'AI chat within quotas', 'Interact on the device'],
		classWork: {
			readingNeedsDatabase: false,
			write: {
				work: unitWork(
					{ invocations: 1, functionCpuMs: 30, functionKb: 2, databaseQueries: 3, cacheCommands: 2 },
					'modelled',
					'A form action: one function run (30 ms), a session read, a row write and an audit row, two limiter commands.',
				),
				needsDatabase: true,
			},
			agentCall: {
				work: unitWork(
					{ invocations: 1, functionCpuMs: 15, functionKb: 4, databaseQueries: 1, cacheCommands: 2 },
					'modelled',
					'One pattern MCP tool call: one function run reading the built registry, one telemetry row, two limiter commands. Not measured (#84 §6).',
				),
				needsDatabase: false,
			},
			crawlerFetch: fileDocumentFetch(
				30,
				'The prerendered document from the CDN; a crawler runs no script, so no landing ping (#84: pages are files).',
			),
			cacheableShare: 0,
		},
		sessionWork: {
			fileRequests: 149,
			fileKb: 1200,
			invocations: 2,
			functionCpuMs: 20,
			functionKb: 1,
			hostCpuMs: 0,
			databaseQueries: 1,
			cacheCommands: 2,
			replicationKb: 0,
			basis: 'measured',
			note: '#84: a cold load is 127–131 CDN requests and ≈0.8 MB, a navigation 5–11 requests; the landing ping is one invocation (7–15 ms) and one page-view write; ≈2 limiter commands.',
		},
		standing: {
			regions: 1,
			hostsPerRegion: 0,
			database: 'scale-to-zero',
			databaseComputesPerRegion: 1,
			databaseCu: 0.25,
			backgroundQueriesPerDay: 257,
			basis: 'modelled',
			note: 'Backed out of the observed 59 % awake share in December (#84) with the duty-cycle model; it already includes today’s small human traffic.',
		},
		allowances: [
			'vercel-cdn-requests',
			'vercel-transfer',
			'vercel-usage-credit',
			'vercel-function-duration',
			'neon-free-compute',
			'neon-free-storage',
			'upstash-free-commands',
			'r2-free-storage',
			'groq-free-tokens',
		],
		costUnits: [
			'invocations',
			'activeCpuHours',
			'cdnRequests',
			'dataTransferGb',
			'originTransferGb',
			'databaseComputeHours',
			'cacheCommands',
			'deviceCpu',
			'operatorHours',
		],
		failures: [
			{
				when: 'Neon compute quota spent',
				effect: 'Database-backed paths (sign-in, blog, Desk, telemetry) fail; every file page keeps working.',
			},
			{
				when: 'Upstash quota spent',
				effect: 'Shared limits count per instance; limits loosen by the instance count.',
			},
			{ when: 'AI quota spent', effect: 'Chat refuses until the provider window resets; nothing else is affected.' },
			{
				when: 'Crawl or attack',
				effect: 'Renders stay within budgets; refusals cost an invocation each; no hard cap on instances.',
			},
		],
		acceptedFindings: [PUBLIC_FILES],
		assumptions: [
			'Session shape (1 cold load + 3 navigations) is #84’s assumption; no session telemetry was readable.',
			'Local CPU stands in for a Vercel vCPU within about ±2×.',
		],
	};
}

function independentlyScaled(): ReferenceArchitecture {
	const model = build(
		'independently-scaled',
		'Independently scaled platform',
		'Hypothetical: always-on application hosts behind a load balancer, a separately scaled API service, a queue and workers, a primary database with a read replica and a shared cache. Public pages stay files.',
		[
			browser(),
			files('CDN + static files + cached pages'),
			readFiles(),
			node({
				id: 'app',
				kind: 'app-server',
				label: 'App hosts (always-on, load-balanced)',
				placement: 'server-persistent',
				responsibilities: ['Per-reader pages', 'Authentication', 'Enqueue work'],
				traits: { holds_secrets: true },
				decisions: ['compute-placement', 'deployment-shape'],
			}),
			node({
				id: 'api',
				kind: 'compute-service',
				label: 'API service (scaled on its own)',
				responsibilities: ['Search and agent API'],
				traits: { cpu_intensive: true },
				decisions: ['deployment-shape'],
			}),
			node({
				id: 'queue',
				kind: 'external-service',
				label: 'Managed message queue',
				responsibilities: ['Buffer work between app and workers'],
				decisions: ['interaction-style'],
				patterns: ['job-scheduling'],
			}),
			node({
				id: 'workers',
				kind: 'background-worker',
				label: 'Workers (queue consumers)',
				placement: 'server-persistent',
				responsibilities: ['Long jobs', 'Notifications'],
				traits: { long_running: true },
				decisions: ['interaction-style'],
			}),
			node({
				id: 'database',
				kind: 'relational-db',
				label: 'Postgres primary (always-on)',
				responsibilities: ['Authoritative writes'],
				decisions: ['data-store'],
			}),
			node({
				id: 'replica',
				kind: 'relational-db',
				label: 'Postgres read replica',
				responsibilities: ['Read traffic'],
				decisions: ['data-store'],
				patterns: ['queries-mutations-split'],
			}),
			node({
				id: 'shared-cache',
				kind: 'cache',
				label: 'Shared cache',
				responsibilities: ['Sessions', 'Shared limits', 'Hot reads'],
			}),
			link({
				id: 'browser-to-app',
				from: 'browser',
				to: 'app',
				protocol: 'http-rest',
				data_flow: 'per-reader pages and writes',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'browser-to-api',
				from: 'browser',
				to: 'api',
				protocol: 'http-rest',
				data_flow: 'search and agent calls',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'app-to-queue',
				from: 'app',
				to: 'queue',
				protocol: 'message-queue',
				data_flow: 'job messages',
				authenticated: 'yes',
				failure_handling: 'queue-redelivery',
			}),
			link({
				id: 'workers-to-queue',
				from: 'workers',
				to: 'queue',
				protocol: 'message-queue',
				data_flow: 'consume job messages',
				authenticated: 'yes',
				failure_handling: 'queue-redelivery',
			}),
			link({
				id: 'app-to-database',
				from: 'app',
				to: 'database',
				protocol: 'sql',
				data_flow: 'writes',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'workers-to-database',
				from: 'workers',
				to: 'database',
				protocol: 'sql',
				data_flow: 'job results',
				authenticated: 'yes',
				failure_handling: 'timeout-and-retry',
			}),
			link({
				id: 'api-to-replica',
				from: 'api',
				to: 'replica',
				protocol: 'sql',
				data_flow: 'read queries',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'database-to-replica',
				from: 'database',
				to: 'replica',
				protocol: 'sql',
				mode: 'async',
				data_flow: 'replication stream',
				authenticated: 'yes',
				failure_handling: 'retry',
			}),
			link({
				id: 'app-to-cache',
				from: 'app',
				to: 'shared-cache',
				protocol: 'cache-protocol',
				data_flow: 'sessions, limits, hot reads',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'api-to-cache',
				from: 'api',
				to: 'shared-cache',
				protocol: 'cache-protocol',
				data_flow: 'limits and cached results',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
		],
	);
	return {
		id: 'independently-scaled',
		title: 'Independently scaled platform',
		current: false,
		model,
		realization: {
			browser: 'deployed',
			files: 'deployed',
			app: 'hypothetical',
			api: 'hypothetical',
			queue: 'hypothetical',
			workers: 'hypothetical',
			database: 'hypothetical',
			replica: 'hypothetical',
			'shared-cache': 'hypothetical',
		},
		flows: {
			request:
				'Public: browser → CDN. Per-reader: browser → load balancer → app host. Search and agents: browser → API service. Long work: app → queue → worker.',
			data: 'Writes to the primary; reads from the replica (with lag); shared state in the cache.',
			compute: 'Always-on hosts sized for peak at a target utilisation; workers drain the queue at their own pace.',
		},
		fits: [
			'Sustained, predictable load with a high database duty cycle.',
			'Parts with different resource profiles, or teams that must deploy independently.',
			'Jobs longer than a serverless function may run.',
		],
		misfits: [
			'Small or spiky demand: standing hosts and an always-on database cost the same at zero visitors.',
			'A solo operator: patching, scaling and on-call fall on one person.',
		],
		capabilities: ['Read', 'Write', 'Sign in', 'Long jobs', 'Independent deployment of parts'],
		classWork: {
			readingNeedsDatabase: false,
			write: {
				work: unitWork(
					{ hostCpuMs: 40, databaseQueries: 3, cacheCommands: 2 },
					'modelled',
					'A form post handled on a host (40 ms) with three statements and two cache commands.',
				),
				needsDatabase: true,
			},
			agentCall: null,
			crawlerFetch: {
				work: unitWork(
					{ fileRequests: 1, fileKb: 25, hostCpuMs: 9, databaseQueries: 0.1, cacheCommands: 1 },
					'modelled',
					'One document: nine in ten from the CDN, the tenth rendered on a host (90 ms, one read).',
				),
				needsDatabase: false,
			},
			cacheableShare: 0,
		},
		sessionWork: {
			fileRequests: 14,
			fileKb: 500,
			invocations: 0,
			functionCpuMs: 0,
			functionKb: 0,
			hostCpuMs: 36,
			databaseQueries: 0.4,
			cacheCommands: 4,
			replicationKb: 0,
			basis: 'modelled',
			note: 'Public pages as files or cached pages (nine in ten from the CDN); the tenth renders on a host (90 ms) with one read.',
		},
		standing: {
			regions: 1,
			hostsPerRegion: 3,
			database: 'always-on',
			databaseComputesPerRegion: 2,
			databaseCu: 1,
			backgroundQueriesPerDay: 0,
			basis: 'modelled',
			note: 'Two app hosts and one API host for redundancy; a primary and a replica at 1 CU each. Sizes are illustrative.',
		},
		allowances: ['vercel-cdn-requests', 'vercel-transfer'],
		costUnits: ['cdnRequests', 'dataTransferGb', 'hostHours', 'databaseComputeHours', 'cacheCommands', 'operatorHours'],
		failures: [
			{ when: 'One host fails', effect: 'The load balancer routes around it; capacity drops until replaced.' },
			{ when: 'Primary database fails', effect: 'Writes stop until failover to the replica; reads continue with lag.' },
			{ when: 'Queue backs up', effect: 'Jobs are late, not lost; the backlog must be watched.' },
			{ when: 'Region outage', effect: 'Everything but CDN files is down until the region returns or is rebuilt.' },
		],
		acceptedFindings: [PUBLIC_FILES],
		assumptions: [
			'No host or database price is in the dated list: standing capacity is counted in hours, not money.',
			'The CDN and its allowance are the same as v10r’s, to keep the read path comparable.',
		],
	};
}

function multiRegion(): ReferenceArchitecture {
	const model = build(
		'multi-region',
		'Distributed multi-region platform',
		'Hypothetical: the independently scaled platform in two regions behind global routing, with a promotable cross-region replica (warm standby). Public pages stay files on a global CDN.',
		[
			zone('application-us', 'Application (second region)', 'application'),
			zone('data-us', 'Data stores (second region)', 'data'),
			browser(),
			files('Global CDN + static files'),
			readFiles(),
			node({
				id: 'routing',
				kind: 'external-service',
				label: 'Global traffic routing (DNS / anycast)',
				responsibilities: ['Route readers to the nearest healthy region', 'Fail over'],
				patterns: ['resilience-policy'],
			}),
			node({
				id: 'app-eu',
				kind: 'app-server',
				label: 'App hosts (region 1)',
				placement: 'server-persistent',
				responsibilities: ['Per-reader pages', 'Writes'],
				traits: { holds_secrets: true },
				decisions: ['deployment-shape'],
			}),
			node({
				id: 'app-us',
				kind: 'app-server',
				label: 'App hosts (region 2)',
				placement: 'server-persistent',
				responsibilities: ['Per-reader pages', 'Reads; writes forwarded to region 1'],
				traits: { holds_secrets: true },
				decisions: ['deployment-shape'],
			}),
			into('app-us', 'application-us'),
			node({
				id: 'database-eu',
				kind: 'relational-db',
				label: 'Postgres primary (region 1)',
				responsibilities: ['Authoritative writes'],
				decisions: ['data-store'],
			}),
			node({
				id: 'database-us',
				kind: 'relational-db',
				label: 'Postgres replica (region 2, promotable)',
				responsibilities: ['Local reads', 'Standby for failover'],
				decisions: ['data-store'],
			}),
			into('database-us', 'data-us'),
			node({
				id: 'cache-eu',
				kind: 'cache',
				label: 'Regional cache (region 1)',
				responsibilities: ['Sessions, limits'],
			}),
			node({
				id: 'cache-us',
				kind: 'cache',
				label: 'Regional cache (region 2)',
				responsibilities: ['Sessions, limits'],
			}),
			into('cache-us', 'data-us'),
			link({
				id: 'browser-to-routing',
				from: 'browser',
				to: 'routing',
				protocol: 'http-rest',
				data_flow: 'every dynamic request',
				authenticated: 'yes',
				failure_handling: 'retry',
			}),
			link({
				id: 'routing-to-app-eu',
				from: 'routing',
				to: 'app-eu',
				protocol: 'http-rest',
				data_flow: 'requests near region 1',
				authenticated: 'yes',
				failure_handling: 'timeout-and-retry',
			}),
			link({
				id: 'routing-to-app-us',
				from: 'routing',
				to: 'app-us',
				protocol: 'http-rest',
				data_flow: 'requests near region 2',
				authenticated: 'yes',
				failure_handling: 'timeout-and-retry',
			}),
			link({
				id: 'app-eu-to-database-eu',
				from: 'app-eu',
				to: 'database-eu',
				protocol: 'sql',
				data_flow: 'reads and writes',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'app-us-to-database-us',
				from: 'app-us',
				to: 'database-us',
				protocol: 'sql',
				data_flow: 'local reads',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'app-us-to-database-eu',
				from: 'app-us',
				to: 'database-eu',
				protocol: 'sql',
				data_flow: 'writes across regions',
				authenticated: 'yes',
				failure_handling: 'timeout-and-retry',
			}),
			link({
				id: 'database-eu-to-database-us',
				from: 'database-eu',
				to: 'database-us',
				protocol: 'sql',
				mode: 'async',
				data_flow: 'cross-region replication stream',
				authenticated: 'yes',
				failure_handling: 'retry',
			}),
			link({
				id: 'app-eu-to-cache-eu',
				from: 'app-eu',
				to: 'cache-eu',
				protocol: 'cache-protocol',
				data_flow: 'sessions, limits',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
			link({
				id: 'app-us-to-cache-us',
				from: 'app-us',
				to: 'cache-us',
				protocol: 'cache-protocol',
				data_flow: 'sessions, limits',
				authenticated: 'yes',
				failure_handling: 'timeout',
			}),
		],
	);
	const realization: Record<string, ComponentRealization> = Object.fromEntries(
		model.nodes.map((entry) => [
			entry.id,
			entry.id === 'browser' || entry.id === 'files' ? 'deployed' : 'hypothetical',
		]),
	);
	return {
		id: 'multi-region',
		title: 'Distributed multi-region platform',
		current: false,
		model,
		realization,
		flows: {
			request:
				'Public: browser → nearest CDN edge. Dynamic: browser → global routing → nearest healthy region. Writes go to the primary region.',
			data: 'One primary region for writes; an asynchronous replica in the second region serves reads and stands by (RPO = replication lag).',
			compute: 'Hosts in both regions, each sized to carry the whole load if the other fails.',
		},
		fits: [
			'A recovery objective of minutes for a whole region (warm standby, AWS REL13).',
			'Readers on several continents where the propagation floor exceeds the latency objective.',
			'Data residency.',
		],
		misfits: [
			'Static or mostly static content: a CDN already serves every region.',
			'Recovery objectives of hours: backup and restore in one region costs a fraction.',
			'Write-heavy workloads needing strong consistency everywhere.',
		],
		capabilities: ['Read', 'Write', 'Sign in', 'Long jobs', 'Survive a region outage', 'Regional data placement'],
		classWork: {
			readingNeedsDatabase: false,
			write: {
				work: unitWork(
					{ hostCpuMs: 40, databaseQueries: 3, cacheCommands: 2, replicationKb: 2 },
					'modelled',
					'As the independently scaled platform, plus about 2 KB replicated to the other region.',
				),
				needsDatabase: true,
			},
			agentCall: null,
			crawlerFetch: {
				work: unitWork(
					{ fileRequests: 1, fileKb: 25, hostCpuMs: 9, databaseQueries: 0.1, cacheCommands: 1 },
					'modelled',
					'One document: nine in ten from the CDN, the tenth rendered on a host (90 ms, one read).',
				),
				needsDatabase: false,
			},
			cacheableShare: 0,
		},
		sessionWork: {
			fileRequests: 14,
			fileKb: 500,
			invocations: 0,
			functionCpuMs: 0,
			functionKb: 0,
			hostCpuMs: 36,
			databaseQueries: 0.4,
			cacheCommands: 4,
			replicationKb: 2,
			basis: 'modelled',
			note: 'As the independently scaled platform, plus about 2 KB of replication per session for its writes.',
		},
		standing: {
			regions: 2,
			hostsPerRegion: 3,
			database: 'always-on',
			databaseComputesPerRegion: 1,
			databaseCu: 1,
			backgroundQueriesPerDay: 0,
			basis: 'modelled',
			note: 'Each region carries full load on its own (N+1 by region), so standing capacity doubles.',
		},
		allowances: ['vercel-cdn-requests', 'vercel-transfer'],
		costUnits: [
			'cdnRequests',
			'dataTransferGb',
			'hostHours',
			'databaseComputeHours',
			'cacheCommands',
			'interRegionTransferGb',
			'operatorHours',
		],
		failures: [
			{
				when: 'Region outage',
				effect:
					'Routing sends readers to the other region; writes stop until the replica is promoted; writes inside the replication lag are lost.',
			},
			{
				when: 'Network partition between regions',
				effect: 'Region 2 serves stale reads; its writes fail or queue (consistency over availability for writes).',
			},
			{ when: 'Untested failover', effect: 'The design’s promise does not hold: drills are part of the cost.' },
		],
		acceptedFindings: [PUBLIC_FILES],
		assumptions: [
			'Warm standby, not active–active: one write region avoids conflict resolution.',
			'Region names are placeholders; distances and residency depend on the readers.',
		],
	};
}

/** The six profiles, in order of standing infrastructure (not of merit). */
export function referenceArchitectures(): ReferenceArchitecture[] {
	return [minimalStatic(), browserInteractive(), fullStack(), v10rHybrid(), independentlyScaled(), multiRegion()];
}

export function referenceArchitecture(id: ReferenceArchitectureId): ReferenceArchitecture {
	const found = referenceArchitectures().find((entry) => entry.id === id);
	if (!found) throw new Error(`No reference architecture "${id}"`);
	return found;
}

/** Operational complexity, counted by the comparison engine plus standing units: counts, never a score. */
export interface OperationalComplexity {
	deploymentUnits: number;
	managedDependencies: number;
	networkConnections: number;
	synchronousNetworkConnections: number;
	trustBoundaryCrossings: number;
	/** Always-on hosts plus always-on database computes, across regions. */
	standingUnits: number;
	regions: number;
	hypotheticalComponents: number;
}

export function operationalComplexity(architecture: ReferenceArchitecture): OperationalComplexity {
	const summary = compareArchitectures(architecture.model, architecture.model).baseline;
	const { standing } = architecture;
	const alwaysOnDatabases = standing.database === 'always-on' ? standing.databaseComputesPerRegion : 0;
	return {
		deploymentUnits: summary.deployment_units.length,
		managedDependencies: summary.managed_dependencies.length,
		networkConnections: summary.network_connections,
		synchronousNetworkConnections: summary.synchronous_network_connections,
		trustBoundaryCrossings: summary.trust_boundary_crossings,
		standingUnits: standing.regions * (standing.hostsPerRegion + alwaysOnDatabases),
		regions: standing.regions,
		hypotheticalComponents: Object.values(architecture.realization).filter((value) => value === 'hypothetical').length,
	};
}
