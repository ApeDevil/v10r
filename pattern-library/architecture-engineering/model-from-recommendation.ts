/**
 * Transfer an Explore result into Design: a deterministic starting model built from the
 * alternatives the engine chose, with each node linked to the decisions that put it there.
 *
 * It is a starting point, not a finished design: properties the profile leaves unknown stay
 * unknown in the model (authentication and failure handling of new connections start as
 * `unknown`), so Engineer mode shows exactly what still has to be decided.
 */
import type { ArchitectureLayout, ArchitectureModel } from './architecture-model.ts';
import type { ArchitectureRecommendation } from './explore.ts';
import {
	addConnection,
	addNode,
	createArchitectureModel,
	type ModelOperation,
	type NewConnection,
	type NewNode,
	updateNode,
} from './model-operations.ts';
import { NODE_KINDS, type NodeKind, type WorkloadProfile, type ZoneKind } from './vocabulary.ts';

interface Choices {
	chosen: Record<string, string>;
	profile: WorkloadProfile;
}

type Component = Pick<NewNode, 'responsibilities' | 'decisions' | 'placement' | 'traits'>;

interface DesignPart {
	components?: Partial<Record<NodeKind, Component>>;
	connectionsIfUnconnected?: (NewConnection & { from: NodeKind; to: NodeKind })[];
}

const BROWSER_TO_WORKER = {
	from: 'browser-app',
	to: 'browser-worker',
	protocol: 'post-message',
	data_flow: 'input buffers (transferred) and results',
} as const;

function browserAndServer(): DesignPart {
	return {
		components: {
			'browser-app': { responsibilities: ['User interface'] },
			'app-server': {
				responsibilities: ['Pages and API', 'Authentication and authorization'],
				traits: { holds_secrets: true },
			},
		},
		connectionsIfUnconnected: [
			{ from: 'browser-app', to: 'app-server', protocol: 'http-rest', data_flow: 'page and API requests' },
		],
	};
}

function whereTheWorkRuns({ chosen, profile }: Choices): DesignPart {
	const runs = `Runs ${profile.workload === 'unknown' ? 'the workload' : `the ${profile.workload} workload`}`;
	const decisions = ['compute-placement'];
	const cpu_intensive = profile.compute === 'moderate' || profile.compute === 'heavy';
	switch (chosen['compute-placement']) {
		case 'browser-main-thread':
			return { components: { 'browser-app': { responsibilities: [runs], decisions, traits: { cpu_intensive } } } };
		case 'browser-worker':
			return {
				components: {
					'browser-worker': { responsibilities: [`${runs} off the main thread`], decisions, traits: { cpu_intensive } },
				},
				connectionsIfUnconnected: [BROWSER_TO_WORKER],
			};
		case 'background-job':
			return {
				components: {
					'background-worker': {
						responsibilities: [`${runs} as a job`],
						decisions,
						traits: { long_running: true, cpu_intensive },
					},
				},
			};
		case 'separate-service':
			return {
				components: {
					'compute-service': {
						responsibilities: [runs],
						decisions,
						traits: { cpu_intensive: true, distinct_runtime: chosen['compute-runtime'] === 'rust-native-service' },
					},
				},
				connectionsIfUnconnected: [
					{
						from: 'app-server',
						to: 'compute-service',
						protocol: chosen['interaction-style'] === 'typed-rpc' ? 'typed-rpc' : 'http-rest',
						data_flow: 'compute requests and results',
					},
				],
			};
		default:
			return { components: { 'app-server': { responsibilities: [runs], decisions } } };
	}
}

function wasmKernel({ chosen }: Choices): DesignPart {
	if (chosen['compute-runtime'] !== 'rust-wasm-browser') return {};
	const decisions = ['compute-runtime'];
	return {
		components: {
			'browser-worker': { responsibilities: ['Hosts the wasm kernel'], decisions },
			'wasm-module': {
				placement: 'browser-worker',
				responsibilities: ['The measured hot loop, in Rust'],
				decisions,
				traits: { cpu_intensive: true, distinct_runtime: true },
			},
		},
		connectionsIfUnconnected: [
			BROWSER_TO_WORKER,
			{
				from: 'browser-worker',
				to: 'wasm-module',
				protocol: 'wasm-call',
				data_flow: 'pointers into resident linear memory',
			},
		],
	};
}

function relationalDatabase({ chosen }: Choices): DesignPart {
	const queuesJobs = chosen['compute-placement'] === 'background-job';
	const processesInSql = chosen['processing-locality'] === 'sql-in-database';
	const storesRecords = ['postgres', 'redis-cache', 'object-storage'].includes(chosen['data-store']);
	if (!queuesJobs && !processesInSql && !storesRecords) return {};
	return {
		components: {
			'relational-db': {
				responsibilities: ['Authoritative data', ...(processesInSql ? ['Filtering and aggregation in SQL'] : [])],
				decisions: ['data-store', ...(processesInSql ? ['processing-locality'] : [])],
			},
		},
		connectionsIfUnconnected: [
			{ from: 'app-server', to: 'relational-db', protocol: 'sql', data_flow: 'queries and writes' },
			...(queuesJobs
				? ([
						{
							from: 'app-server',
							to: 'relational-db',
							protocol: 'sql',
							data_flow: 'enqueue job rows in the same transaction',
						},
						{
							from: 'background-worker',
							to: 'relational-db',
							protocol: 'database-outbox',
							data_flow: 'claims job rows, writes results',
							mode: 'async',
						},
					] as const)
				: []),
		],
	};
}

function otherDataStore({ chosen, profile }: Choices): DesignPart {
	const decisions = ['data-store'];
	switch (chosen['data-store']) {
		case 'object-storage': {
			const toStorage = { to: 'object-storage', protocol: 'object-storage-api' } as const;
			return {
				components: { 'object-storage': { responsibilities: ['Files and media'], decisions } },
				connectionsIfUnconnected: [
					{ from: 'app-server', ...toStorage, data_flow: 'signed URLs and metadata' },
					...(profile.dataOrigin === 'user-device'
						? [{ from: 'browser-app' as const, ...toStorage, data_flow: 'direct upload through a signed URL' }]
						: []),
					...(chosen['compute-placement'] === 'background-job'
						? [{ from: 'background-worker' as const, ...toStorage, data_flow: 'reads inputs, writes outputs' }]
						: []),
				],
			};
		}
		case 'redis-cache':
			return {
				components: { cache: { responsibilities: ['Repeat-read cache'], decisions } },
				connectionsIfUnconnected: [
					{ from: 'app-server', to: 'cache', protocol: 'cache-protocol', data_flow: 'cached reads' },
				],
			};
		case 'graph-db':
			return {
				components: { 'graph-db': { responsibilities: ['Relationship traversals'], decisions } },
				connectionsIfUnconnected: [{ from: 'app-server', to: 'graph-db', protocol: 'cypher', data_flow: 'traversals' }],
			};
		case 'indexeddb':
			return {
				components: {
					'browser-app': { responsibilities: ['Offline copy in IndexedDB, synced to the server'], decisions },
				},
			};
		case 'browser-memory':
			return {
				components: { 'browser-app': { responsibilities: ['Working set kept in browser memory'], decisions } },
			};
		default:
			return {};
	}
}

function liveUpdates({ chosen }: Choices): DesignPart {
	const style = chosen['interaction-style'];
	if (style !== 'sse' && style !== 'websocket') return {};
	return {
		connectionsIfUnconnected: [{ from: 'browser-app', to: 'app-server', protocol: style, data_flow: 'live updates' }],
	};
}

function persistentServer({ chosen }: Choices): DesignPart {
	const stateful = chosen['interaction-style'] === 'websocket';
	if (!stateful && chosen['deployment-shape'] !== 'persistent-monolith') return {};
	return {
		components: {
			'app-server': { placement: 'server-persistent', decisions: ['deployment-shape'], traits: { stateful } },
		},
	};
}

const DESIGN_PARTS = [
	browserAndServer,
	whereTheWorkRuns,
	wasmKernel,
	relationalDatabase,
	otherDataStore,
	liveUpdates,
	persistentServer,
];

function accepted(result: ModelOperation): ArchitectureModel {
	if (!result.ok) throw new Error(`model-from-recommendation: refused (${result.refusal})`);
	return result.model;
}

function withComponent(model: ArchitectureModel, kind: NodeKind, component: Component): ArchitectureModel {
	const present = model.nodes.find((node) => node.id === kind);
	if (!present) return accepted(addNode(model, { id: kind, kind, ...component }));
	return accepted(
		updateNode(model, kind, {
			...component,
			responsibilities: [...new Set([...present.responsibilities, ...(component.responsibilities ?? [])])],
			decisions: [...new Set([...present.decisions, ...(component.decisions ?? [])])],
		}),
	);
}

function withPart(model: ArchitectureModel, part: DesignPart): ArchitectureModel {
	let extended = model;
	for (const [kind, component] of Object.entries(part.components ?? {}))
		extended = withComponent(extended, kind as NodeKind, component);
	for (const connection of part.connectionsIfUnconnected ?? []) {
		const connected = extended.connections.some(({ from, to }) => from === connection.from && to === connection.to);
		if (!connected) extended = accepted(addConnection(extended, connection));
	}
	return extended;
}

export function modelFromRecommendation(
	{ outcomes, profile, engine_revision }: ArchitectureRecommendation,
	id = 'explored-architecture',
	name = 'Explored architecture',
): ArchitectureModel {
	const chosen = Object.fromEntries(outcomes.map((outcome) => [outcome.decision, outcome.chosen.id]));
	return {
		...DESIGN_PARTS.map((part) => part({ chosen, profile })).reduce(withPart, createArchitectureModel(id, name)),
		constraints: profile.sensitivity === 'unknown' ? [] : [`Data sensitivity: ${profile.sensitivity}`],
		description: `Built from an Explore recommendation (engine revision ${engine_revision}). Properties the profile left unknown stay unknown.`,
	};
}

const COLUMN: Record<ZoneKind, number> = { client: 0, application: 320, data: 640, 'third-party': 960 };

/** A deterministic first layout: one column per zone kind, nodes stacked in model order. */
export function layoutByZone(model: ArchitectureModel): ArchitectureLayout {
	const zoneKind = new Map(model.zones.map((zone) => [zone.id, zone.kind]));
	const rows = new Map<number, number>();
	const positions: ArchitectureLayout['positions'] = {};
	for (const node of model.nodes) {
		const x = COLUMN[zoneKind.get(node.zone) ?? NODE_KINDS[node.kind].zone];
		const row = rows.get(x) ?? 0;
		rows.set(x, row + 1);
		positions[node.id] = { x, y: row * 140 };
	}
	return { format: 1, positions };
}
