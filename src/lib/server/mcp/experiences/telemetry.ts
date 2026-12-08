/**
 * Diagnostic evidence for the experiences MCP: one structured log line per request, tagged
 * `mcp.experiences`, readable in the deployment's runtime logs. Experimental surfaces stay out of
 * `mcp.call_log`: its `mcp_surface` enum names the qualified surfaces, and widening it is a schema
 * change this experiment does not need before human acceptance.
 *
 * What is written: method, tool, outcome, protocol versions, self-reported client name and timing.
 * What is never written: arguments, answers, the caller's address. The tools are read-only over
 * public content, so nothing about a call is worth keeping beyond "who called what, did it work".
 */
import type { McpCallObservation, McpCallObserver } from '../types';
import type { DistributionId } from './distributions.ts';

/** The tag every line carries: search the runtime logs for it. */
export const EXPERIENCES_LOG_TAG = 'mcp.experiences';

export type ExperiencesLogLine = {
	tag: typeof EXPERIENCES_LOG_TAG;
	/** Which distribution served the call (`distributions.ts`). */
	distribution: DistributionId;
	method: string | null;
	tool: string | null;
	stage: McpCallObservation['stage'];
	status: number;
	isError: boolean;
	diag: string | null;
	rpcErrorCode: number | null;
	client: string | null;
	clientVersion: string | null;
	requestedProtocolVersion: string | null;
	servedProtocolVersion: string | null;
	gateMs: number;
	handleMs: number;
};

export function experiencesLogLine(
	observation: McpCallObservation,
	gateMs: number,
	distribution: DistributionId = 'experiences',
): ExperiencesLogLine {
	return {
		tag: EXPERIENCES_LOG_TAG,
		distribution,
		method: observation.method,
		tool: observation.toolName,
		stage: observation.stage,
		status: observation.status,
		isError: observation.isError,
		diag: observation.diag,
		rpcErrorCode: observation.rpcErrorCode,
		// Self-reported and unverified; bounded so a client cannot write a novel into the log.
		client: observation.clientName?.slice(0, 64) ?? null,
		clientVersion: observation.clientVersion?.slice(0, 32) ?? null,
		requestedProtocolVersion: observation.requestedProtocolVersion,
		servedProtocolVersion: observation.servedProtocolVersion,
		gateMs,
		handleMs: Math.round(observation.handleMs),
	};
}

export function createExperiencesObserver(
	gateMs: number,
	write: (line: string) => void = console.info,
	distribution: DistributionId = 'experiences',
): McpCallObserver {
	return { observe: (observation) => write(JSON.stringify(experiencesLogLine(observation, gateMs, distribution))) };
}
