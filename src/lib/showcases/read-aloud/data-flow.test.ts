import { describe, expect, it } from 'vitest';
import { activeEdges, FLOW_EDGES, FLOW_SCENARIOS, scenarioOfPhase } from './data-flow.ts';

describe('data flow', () => {
	it('never sends text or audio across the device boundary, in any case', () => {
		const outward = FLOW_EDGES.filter(
			(edge) => edge.crossesBoundary && edge.to !== 'browser' && edge.to !== 'neural-runtime',
		);
		expect(outward.map((edge) => edge.id)).toEqual(['source-check', 'request']);
		for (const steps of Object.values(FLOW_SCENARIOS)) {
			for (const outwardStep of ['source-check', 'request'] as const) {
				if (steps.includes(outwardStep)) expect(steps.indexOf('authorize')).toBeLessThan(steps.indexOf(outwardStep));
			}
		}
	});

	it('reaches the model repository only in the cases that ask for it, after authorization, and reuses a kept voice without transfer', () => {
		expect(activeEdges('native').has('request')).toBe(false);
		expect(activeEdges('declined').has('request')).toBe(false);
		expect(activeEdges('cached').has('request')).toBe(false);
		expect(activeEdges('cached').has('runtime')).toBe(false);
		expect(activeEdges('cached').has('source-check')).toBe(false);
		expect(activeEdges('declined').has('source-check')).toBe(false);
		expect(FLOW_SCENARIOS.provisioning.indexOf('source-check')).toBeLessThan(
			FLOW_SCENARIOS.provisioning.indexOf('request'),
		);
		expect(activeEdges('provisioning').has('verify-store')).toBe(true);
		expect(FLOW_SCENARIOS.provisioning.indexOf('verify-store')).toBeLessThan(
			FLOW_SCENARIOS.provisioning.indexOf('load'),
		);
		expect(FLOW_SCENARIOS.provisioning.indexOf('verify-store')).toBeLessThan(
			FLOW_SCENARIOS.provisioning.indexOf('runtime'),
		);
	});

	it('derives the case shown as now from the demo state, and none while the offer only stands', () => {
		expect(scenarioOfPhase('closed', null)).toBe('native');
		expect(scenarioOfPhase('offer', null)).toBeNull();
		expect(scenarioOfPhase('ready', 'warm')).toBe('cached');
		expect(scenarioOfPhase('speaking', 'cold')).toBe('provisioning');
		expect(scenarioOfPhase('failed', null)).toBe('failed');
	});
});
