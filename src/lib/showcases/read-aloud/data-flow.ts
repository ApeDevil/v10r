import type { DemoPhase } from './voice-demo.ts';

export type FlowNodeId =
	| 'static-delivery'
	| 'model-repository'
	| 'source-repository'
	| 'browser'
	| 'native-engine'
	| 'neural-runtime'
	| 'model-storage'
	| 'audio-output';

export type FlowEdgeId =
	| 'page'
	| 'runtime'
	| 'source-check'
	| 'request'
	| 'model-bytes'
	| 'verify-store'
	| 'load'
	| 'native-text'
	| 'native-audio'
	| 'neural-text'
	| 'neural-audio'
	| 'delete';

export type FlowScenarioId = 'native' | 'provisioning' | 'cached' | 'declined' | 'failed' | 'deleted';

export type FlowStepId = FlowEdgeId | 'authorize' | 'refuse' | 'stop';

export interface FlowNode {
	id: FlowNodeId;
	onDevice: boolean;
	x: number;
	y: number;
}

export interface FlowEdge {
	id: FlowEdgeId;
	from: FlowNodeId;
	to: FlowNodeId;
	crossesBoundary: boolean;
}

export const FLOW_NODES: readonly FlowNode[] = [
	{ id: 'static-delivery', onDevice: false, x: 90, y: 60 },
	{ id: 'model-repository', onDevice: false, x: 90, y: 300 },
	{ id: 'source-repository', onDevice: false, x: 90, y: 180 },
	{ id: 'browser', onDevice: true, x: 340, y: 180 },
	{ id: 'native-engine', onDevice: true, x: 560, y: 70 },
	{ id: 'neural-runtime', onDevice: true, x: 560, y: 180 },
	{ id: 'model-storage', onDevice: true, x: 340, y: 320 },
	{ id: 'audio-output', onDevice: true, x: 740, y: 180 },
];

export const FLOW_EDGES: readonly FlowEdge[] = [
	{ id: 'page', from: 'static-delivery', to: 'browser', crossesBoundary: true },
	{ id: 'runtime', from: 'static-delivery', to: 'neural-runtime', crossesBoundary: true },
	{ id: 'source-check', from: 'browser', to: 'source-repository', crossesBoundary: true },
	{ id: 'request', from: 'browser', to: 'model-repository', crossesBoundary: true },
	{ id: 'model-bytes', from: 'model-repository', to: 'browser', crossesBoundary: true },
	{ id: 'verify-store', from: 'browser', to: 'model-storage', crossesBoundary: false },
	{ id: 'load', from: 'model-storage', to: 'neural-runtime', crossesBoundary: false },
	{ id: 'native-text', from: 'browser', to: 'native-engine', crossesBoundary: false },
	{ id: 'native-audio', from: 'native-engine', to: 'audio-output', crossesBoundary: false },
	{ id: 'neural-text', from: 'browser', to: 'neural-runtime', crossesBoundary: false },
	{ id: 'neural-audio', from: 'neural-runtime', to: 'audio-output', crossesBoundary: false },
	{ id: 'delete', from: 'browser', to: 'model-storage', crossesBoundary: false },
];

export const FLOW_SCENARIOS: Readonly<Record<FlowScenarioId, readonly FlowStepId[]>> = {
	native: ['page', 'native-text', 'native-audio'],
	provisioning: [
		'page',
		'authorize',
		'source-check',
		'runtime',
		'request',
		'model-bytes',
		'verify-store',
		'load',
		'neural-text',
		'neural-audio',
	],
	cached: ['page', 'runtime', 'load', 'neural-text', 'neural-audio'],
	declined: ['page', 'refuse', 'native-text', 'native-audio'],
	failed: ['page', 'authorize', 'source-check', 'stop', 'native-text', 'native-audio'],
	deleted: ['delete', 'native-text', 'native-audio'],
};

export const FLOW_SCENARIO_ORDER: readonly FlowScenarioId[] = [
	'native',
	'provisioning',
	'cached',
	'declined',
	'failed',
	'deleted',
];

export function activeEdges(scenario: FlowScenarioId): ReadonlySet<FlowEdgeId> {
	const edges = new Set<FlowEdgeId>();
	for (const step of FLOW_SCENARIOS[scenario]) {
		if (FLOW_EDGES.some((edge) => edge.id === step)) edges.add(step as FlowEdgeId);
	}
	return edges;
}

export function scenarioOfPhase(phase: DemoPhase, start: 'cold' | 'warm' | null): FlowScenarioId | null {
	switch (phase) {
		case 'closed':
			return 'native';
		case 'declined':
			return 'declined';
		case 'checking':
		case 'downloading':
			return 'provisioning';
		case 'loading':
		case 'ready':
		case 'speaking':
			return start === 'warm' ? 'cached' : 'provisioning';
		case 'failed':
			return 'failed';
		case 'deleted':
			return 'deleted';
		case 'offer':
			return null;
	}
}
