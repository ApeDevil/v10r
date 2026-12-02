/**
 * One approved MCP call: the terms a human approves, and the single `tools/call` that runs under
 * them — verified, sent at most once, settled without overclaiming.
 *
 * This module holds only what is MCP's own. Who may execute, the consent window (on the database
 * clock), the "at most once" claim, the receipt and its persistence are the external-operations
 * domain's (`#lib/server/external-operations`); `operation-adapter.ts` plugs this primitive into
 * it. There is no second approval record, receipt store or expiry here (A-3, A-7).
 *
 * `callApprovedPeerTool` compares every term with the live state immediately before the call and
 * refuses with the first that breaks:
 *
 *   arguments_mismatch · peer_mismatch · endpoint_changed · tool_revoked · permission_changed ·
 *   peer_unreachable · tool_removed · contract_drift · tool_withheld · disclosure_refused
 *
 * The tool is re-listed (a fresh `tools/list`) and re-fingerprinted. **A fingerprint proves the
 * advertised contract, not behaviour**: the name, description, schemas and annotations are the
 * ones the user saw; what the peer's code does with the arguments is the peer's to keep.
 *
 * The settlement's `outcome` is one of four words, each a report of a different strength:
 *  - `succeeded` — the peer ANSWERED and reported success (a report; v10r did not observe it);
 *  - `failed` — the peer answered with an error, or provably nothing was sent;
 *  - `unknown` — the request may have reached the peer and no reliable answer came back;
 *  - `refused` — a pre-call check failed; nothing was sent.
 * `delivery` says the same from the wire's side. A call whose outcome is unknown is never re-sent.
 */
import { createHash } from 'node:crypto';
import type { ExternalDelivery, ExternalOutcome } from '#lib/server/external-operations/index.ts';
import { provablyNotSent } from '#lib/server/http/pinned-fetch.ts';
import { canonicalJson } from '#lib/utils/canonical-json.ts';
import { MAX_PEER_RESULT_CHARS, PEER_CALL_TIMEOUT_MS } from './config';
import { type DisclosureRefusal, type PeerCallDisclosure, preparePeerArguments } from './disclosure';
import { PeerEndpointError, PRE_SEND_PROBLEMS } from './endpoint-guard';
import type { McpPeer } from './peer';
import {
	callDefinition,
	isRequestTimeout,
	isResponseTooLarge,
	type PeerCallResult,
	readPeerCallResult,
	settledPeerCall,
} from './peer-call';
import { listPeerTools, type PeerConnection } from './peer-tools';
import { type ProjectedPeerTool, peerToolName, projectPeerTools } from './projection';

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** sha-256 of the canonical JSON of `args` — what an approval binds the arguments by. */
export function peerArgumentsHash(args: unknown): string {
	return sha256(canonicalJson(args));
}

/**
 * The operator policy one tool's call depends on, as a digest: the endpoint, the credential
 * reference, whether the tool is allowed and read-only, its rule, the disclosure bound and the
 * private destinations. A change to any of them — not to another tool's entry — invalidates
 * the approvals pending for this tool.
 */
export function peerPermissionDigest(peer: McpPeer, remoteName: string): string {
	return sha256(
		canonicalJson({
			url: peer.url,
			auth: peer.auth,
			allowed: peer.policy.allowTools.includes(remoteName),
			readOnly: peer.policy.readOnlyTools.includes(remoteName),
			rule: peer.policy.toolRules?.[remoteName] ?? null,
			disclosure: peer.disclosure ?? null,
			privateDestinations: [...(peer.privateDestinations ?? [])].map((d) => `${d.cidr}|${d.port}`).sort(),
		}),
	);
}

/** What a human approves on the MCP side of one call: every input the call depends on. */
export interface PeerCallTerms {
	peerId: string;
	/** The peer URL (`href`) when the call was drafted. */
	endpoint: string;
	remoteName: string;
	/** The tool's contract fingerprint when the call was drafted. */
	fingerprint: string;
	/** `peerPermissionDigest` when the call was drafted. */
	permissionDigest: string;
	/** `peerArgumentsHash` of the arguments as they will be sent. */
	argumentsHash: string;
}

export type PeerCallDraft =
	| { ok: true; terms: PeerCallTerms; arguments: Record<string, unknown>; disclosure: PeerCallDisclosure }
	| { ok: false; reason: DisclosureRefusal | 'peer_mismatch' };

/**
 * The terms put in front of a human, built from the projected tool and the proposed arguments —
 * refused here already when the arguments would fail disclosure, so a call that can never run is
 * never shown for approval.
 */
export function draftPeerCall(
	peer: McpPeer,
	projected: ProjectedPeerTool,
	args: unknown,
	resolveSecret?: (secretRef: string) => string | undefined,
): PeerCallDraft {
	if (projected.descriptor.peerId !== peer.id) return { ok: false, reason: 'peer_mismatch' };
	const prepared = preparePeerArguments(peer, projected.tool, args, resolveSecret);
	if (!prepared.ok) return prepared;
	const { remoteName } = projected.descriptor;
	return {
		ok: true,
		terms: {
			peerId: peer.id,
			endpoint: new URL(peer.url).href,
			remoteName,
			fingerprint: projected.descriptor.fingerprint,
			permissionDigest: peerPermissionDigest(peer, remoteName),
			argumentsHash: sha256(prepared.canonical),
		},
		arguments: prepared.arguments,
		disclosure: prepared.disclosure,
	};
}

export type PeerCallRefusal =
	| 'arguments_mismatch'
	| 'peer_mismatch'
	| 'endpoint_changed'
	| 'tool_revoked'
	| 'permission_changed'
	| 'peer_unreachable'
	| 'tool_removed'
	| 'contract_drift'
	| 'tool_withheld'
	| 'disclosure_refused';

/** Why a settlement is not `succeeded`. */
export type PeerCallReason =
	| PeerCallRefusal
	| 'cancelled'
	| 'peer_reported_error'
	| 'not_sent'
	| 'timeout'
	| 'response_too_large'
	| 'transport_error';

export interface PeerCallSettlement {
	outcome: ExternalOutcome;
	delivery: ExternalDelivery;
	/** Null exactly when `outcome` is `succeeded`. */
	reason: PeerCallReason | null;
	/** The peer's answer, wrapped; for a refusal or failure, v10r's own wrapped sentence. */
	result: PeerCallResult;
}

export interface CallApprovedPeerToolContext {
	/** The peer config as it is NOW — not the one the call was drafted under. */
	peer: McpPeer;
	connection: PeerConnection;
	/** The arguments the executing side holds; compared with the approved hash. */
	arguments: unknown;
	signal?: AbortSignal;
	timeoutMs?: number;
	listTimeoutMs?: number;
	maxResultChars?: number;
}

const SENTENCES: Record<PeerCallReason, string> = {
	arguments_mismatch: 'Not run: the arguments differ from the approved ones.',
	peer_mismatch: 'Not run: the peer is not the one approved.',
	endpoint_changed: 'Not run: the peer endpoint changed since the approval.',
	tool_revoked: 'Not run: the operator no longer allows this tool.',
	permission_changed: "Not run: the operator's policy for this tool changed since the approval.",
	peer_unreachable: 'Not run: the peer could not be re-checked.',
	tool_removed: 'Not run: the peer no longer lists this tool.',
	contract_drift: 'Not run: the tool changed since it was approved.',
	tool_withheld: 'Not run: the tool is withheld from the catalogue.',
	disclosure_refused: 'Not run: the arguments no longer pass the disclosure check.',
	cancelled: 'The call was cancelled.',
	peer_reported_error: 'The external tool reported an error.',
	not_sent: 'The external tool could not be reached; nothing was sent.',
	timeout: 'The external tool did not answer in time; whether it acted is unknown.',
	response_too_large: 'The external tool answered more than v10r reads; whether it acted is unknown.',
	transport_error: 'The connection failed after the request may have left; whether it acted is unknown.',
};

function settlement(
	terms: PeerCallTerms,
	outcome: ExternalOutcome,
	reason: PeerCallReason | null,
	delivery: ExternalDelivery,
	result?: PeerCallResult,
): PeerCallSettlement {
	const toolName = peerToolName(terms.peerId, terms.remoteName);
	return {
		outcome,
		delivery,
		reason,
		result: result ?? settledPeerCall(toolName, 'failed', reason ? SENTENCES[reason] : ''),
	};
}

/** How a thrown `tools/call` ended: provably unsent, or unknown — never "safe to retry". */
function classifyThrown(
	error: unknown,
	signal?: AbortSignal,
): { outcome: ExternalOutcome; reason: PeerCallReason; delivery: ExternalDelivery } {
	for (let e: unknown = error, depth = 0; e && depth < 6; depth++) {
		if (e instanceof PeerEndpointError && PRE_SEND_PROBLEMS.has(e.problem)) {
			return { outcome: 'failed', reason: 'not_sent', delivery: 'not_sent' };
		}
		e = (e as { cause?: unknown }).cause;
	}
	if (provablyNotSent(error)) return { outcome: 'failed', reason: 'not_sent', delivery: 'not_sent' };
	if (signal?.aborted) return { outcome: 'unknown', reason: 'cancelled', delivery: 'possibly_sent' };
	if (isRequestTimeout(error)) return { outcome: 'unknown', reason: 'timeout', delivery: 'possibly_sent' };
	if (isResponseTooLarge(error)) return { outcome: 'unknown', reason: 'response_too_large', delivery: 'sent' };
	return { outcome: 'unknown', reason: 'transport_error', delivery: 'possibly_sent' };
}

/** The first term the live state breaks, or the projected tool and arguments to send. */
async function verifyTerms(
	terms: PeerCallTerms,
	context: CallApprovedPeerToolContext,
): Promise<
	| { ok: true; projected: ProjectedPeerTool; arguments: Record<string, unknown> }
	| { ok: false; reason: PeerCallRefusal }
> {
	const { peer, connection } = context;
	const refuse = (reason: PeerCallRefusal) => ({ ok: false as const, reason });
	if (peerArgumentsHash(context.arguments) !== terms.argumentsHash) return refuse('arguments_mismatch');
	if (peer.id !== terms.peerId || connection.peer.id !== peer.id) return refuse('peer_mismatch');
	if (new URL(peer.url).href !== terms.endpoint || new URL(connection.peer.url).href !== terms.endpoint) {
		return refuse('endpoint_changed');
	}
	if (!peer.policy.allowTools.includes(terms.remoteName)) return refuse('tool_revoked');
	if (peerPermissionDigest(peer, terms.remoteName) !== terms.permissionDigest) return refuse('permission_changed');

	let listing: Awaited<ReturnType<typeof listPeerTools>>;
	try {
		listing = await listPeerTools(connection, { signal: context.signal, timeoutMs: context.listTimeoutMs });
	} catch {
		return refuse('peer_unreachable');
	}
	const live = listing.tools.find((tool) => tool.name === terms.remoteName);
	if (!live) return refuse('tool_removed');
	if (live.fingerprint !== terms.fingerprint) return refuse('contract_drift');

	// The approval is the pin for this one call: project the live listing under it.
	const projection = projectPeerTools(peer, listing, { [terms.remoteName]: terms.fingerprint });
	const projected = projection.tools.find((t) => t.descriptor.remoteName === terms.remoteName);
	if (!projected) return refuse('tool_withheld');

	const prepared = preparePeerArguments(peer, live, context.arguments, connection.resolveSecret);
	if (!prepared.ok || peerArgumentsHash(prepared.arguments) !== terms.argumentsHash)
		return refuse('disclosure_refused');
	return { ok: true, projected, arguments: prepared.arguments };
}

/**
 * Verify the terms against the live peer, then send the call once. Never retries and never throws
 * for the call's own failure: every ending is a settlement.
 */
export async function callApprovedPeerTool(
	terms: PeerCallTerms,
	context: CallApprovedPeerToolContext,
): Promise<PeerCallSettlement> {
	const verified = await verifyTerms(terms, context);
	if (!verified.ok) return settlement(terms, 'refused', verified.reason, 'not_sent');
	if (context.signal?.aborted) return settlement(terms, 'refused', 'cancelled', 'not_sent');
	try {
		const answer = await context.connection.client.callTool(
			{ name: terms.remoteName, arguments: verified.arguments },
			{
				timeout: context.timeoutMs ?? PEER_CALL_TIMEOUT_MS,
				signal: context.signal,
				toolDefinition: callDefinition(verified.projected),
			},
		);
		const result = readPeerCallResult(
			context.connection,
			verified.projected,
			answer,
			context.maxResultChars ?? MAX_PEER_RESULT_CHARS,
		);
		return answer.isError
			? settlement(terms, 'failed', 'peer_reported_error', 'sent', result)
			: settlement(terms, 'succeeded', null, 'sent', result);
	} catch (error) {
		const { outcome, reason, delivery } = classifyThrown(error, context.signal);
		return settlement(terms, outcome, reason, delivery);
	}
}
