import { describe, expect, it } from 'vitest';
import type { McpCallObservation } from '../types';
import { createExperiencesObserver, EXPERIENCES_LOG_TAG } from './telemetry.ts';

const observation: McpCallObservation = {
	method: 'tools/call',
	toolName: 'open_product_browser',
	diag: null,
	isError: false,
	stage: 'tool',
	status: 200,
	rpcErrorCode: null,
	clientName: 'x'.repeat(500),
	clientVersion: '1.0',
	requestedProtocolVersion: '2025-11-25',
	servedProtocolVersion: '2025-11-25',
	toolCount: null,
	args: { classId: 'secret-looking-argument' },
	responseText: 'the whole answer',
	handleMs: 3.7,
};

describe('experiences telemetry', () => {
	it('writes one tagged line without arguments, answers or addresses', () => {
		const lines: string[] = [];
		createExperiencesObserver(12, (line) => lines.push(line)).observe(observation);
		expect(lines).toHaveLength(1);
		const line = JSON.parse(lines[0]);
		expect(line.tag).toBe(EXPERIENCES_LOG_TAG);
		expect(line.tool).toBe('open_product_browser');
		expect(line.gateMs).toBe(12);
		expect(line.handleMs).toBe(4);
		expect(line.client).toHaveLength(64);
		expect(lines[0]).not.toContain('secret-looking-argument');
		expect(lines[0]).not.toContain('the whole answer');
	});
});
