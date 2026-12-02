/**
 * The MCP half of an external operation — `ExternalOperationAdapter` for `protocol: 'mcp'`.
 *
 * It wraps the MCP primitive (`approved-call.ts`): `draftPeerCall` (disclosure check, secret
 * refusal, the terms an approval binds) and `callApprovedPeerTool` (re-list, re-fingerprint,
 * compare every term, one `tools/call`, no retry, a settlement that does not overclaim). The
 * external-operations domain owns the owner check, the consent window, the claim (the "once")
 * and the receipt; this adapter owns the MCP policy and stores nothing.
 *
 * Authority, revalidated at every step from the operator's CURRENT directory row, for the actor
 * the calling door names (the adapter holds no actor of its own, A-4):
 *  - the peer is live (not revoked) and its audience admits the actor's role NOW;
 *  - the tool is activated, at the pin the operator reviewed;
 *  - the policy digest — the MCP permission digest (endpoint, credential reference, allow list,
 *    the tool's rule: fields, mutates, reversibility; disclosure bound; private destinations),
 *    the pin, the audience — equals the one the approval holds.
 * A peer's annotations never enter any of it.
 */

import { createHash } from 'node:crypto';
import {
	type ExternalExecutionResult,
	type ExternalOperationActor,
	type ExternalOperationAdapter,
	type ExternalOperationBinding,
	type ExternalOperationRequest,
	type ExternalOperationRisk,
	type ExternalPreparation,
	previewExternalArguments,
} from '#lib/server/external-operations/index.ts';
import { audienceAdmits } from '#lib/types/actor-role.ts';
import type { ToolRisk } from '#lib/types/ai-tools.ts';
import { canonicalJson } from '#lib/utils/canonical-json.ts';
import { callApprovedPeerTool, draftPeerCall, type PeerCallDraft, peerPermissionDigest } from './approved-call';
import { peerCallCredential } from './disclosure';
import { peerToolMutates, peerToolReversibility } from './peer';
import { connectDirectoryPeer, type DirectoryPeer, loadDirectoryPeer } from './peer-directory';
import { listPeerTools, type PeerConnection } from './peer-tools';
import { projectPeerTools } from './projection';

export interface McpOperationAdapterOptions {
	/** The operator's directory; default the database. */
	loadPeer?: (peerId: string) => Promise<DirectoryPeer | null>;
	/** How a directory peer is connected; default `connectDirectoryPeer`. */
	connect?: (entry: DirectoryPeer, signal?: AbortSignal) => Promise<PeerConnection>;
}

/** A projected peer tool's risk as an external operation's: anything but `read`/`destructive` is `write`. */
const operationRisk = (risk: ToolRisk): ExternalOperationRisk =>
	risk === 'read' || risk === 'destructive' ? risk : 'write';

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** The digest an MCP approval binds as `policyDigest`: the permission digest, the pin, the audience. */
export function mcpPolicyDigest(entry: DirectoryPeer, remoteName: string): string {
	return sha256(
		canonicalJson({
			permission: peerPermissionDigest(entry.peer, remoteName),
			pin: entry.pins[remoteName] ?? null,
			audience: entry.audience,
		}),
	);
}

async function withConnection<T>(
	connect: NonNullable<McpOperationAdapterOptions['connect']>,
	entry: DirectoryPeer,
	signal: AbortSignal | undefined,
	use: (connection: PeerConnection) => Promise<T>,
): Promise<T> {
	const connection = await connect(entry, signal);
	try {
		return await use(connection);
	} finally {
		await connection.close().catch(() => {});
	}
}

export function createMcpOperationAdapter(options: McpOperationAdapterOptions = {}): ExternalOperationAdapter {
	const loadPeer = options.loadPeer ?? loadDirectoryPeer;
	const connect = options.connect ?? ((entry, signal) => connectDirectoryPeer(entry.peer, { signal }));

	/**
	 * The directory checks shared by prepare, verify and execute, for the actor the door names
	 * now (the proposing turn, the executing approval); a reason string when one fails.
	 */
	async function authority(peerId: string, remoteName: string, ownerId: string, actor: ExternalOperationActor) {
		if (ownerId !== actor.userId) return { ok: false as const, reason: 'user_mismatch' };
		const entry = await loadPeer(peerId);
		if (!entry) return { ok: false as const, reason: 'peer_revoked' };
		if (!audienceAdmits(entry.audience, actor.role)) return { ok: false as const, reason: 'not_permitted' };
		if (!entry.pins[remoteName]) return { ok: false as const, reason: 'tool_revoked' };
		return { ok: true as const, entry };
	}

	return {
		protocol: 'mcp',

		async prepare(request: ExternalOperationRequest): Promise<ExternalPreparation> {
			const checked = await authority(request.peerId, request.operation, request.actor.userId, request.actor);
			if (!checked.ok) return checked;
			const { entry } = checked;
			let drafted: Extract<PeerCallDraft, { ok: true }>;
			// The projection's risk: the operator's read-only list, raised by a peer's destructiveHint.
			let risk: ExternalOperationRisk = 'write';
			try {
				const draft = await withConnection(
					connect,
					entry,
					undefined,
					async (connection): Promise<PeerCallDraft | { ok: false; reason: string }> => {
						const projection = projectPeerTools(entry.peer, await listPeerTools(connection), entry.pins);
						const projected = projection.tools.find((t) => t.descriptor.remoteName === request.operation);
						if (!projected) {
							const withheld = projection.withheld.find((w) => w.remoteName === request.operation);
							return {
								ok: false as const,
								reason: withheld?.reason === 'changed_since_approval' ? 'tool_drift' : 'tool_unavailable',
							};
						}
						risk = operationRisk(projected.descriptor.risk);
						return draftPeerCall(entry.peer, projected, request.arguments, connection.resolveSecret);
					},
				);
				if (!draft.ok) return { ok: false, reason: draft.reason };
				drafted = draft;
			} catch {
				return { ok: false, reason: 'peer_unreachable' };
			}
			const credential = peerCallCredential(entry.peer);
			return {
				ok: true,
				disclosure: {
					protocol: 'mcp',
					peerId: entry.peer.id,
					peerLabel: entry.label,
					destination: drafted.disclosure.destination,
					operation: request.operation,
					fields: drafted.disclosure.argumentFields,
					preview: previewExternalArguments(drafted.arguments),
					bytes: drafted.disclosure.argumentBytes,
					credential:
						credential.kind === 'deployment_bearer'
							? { kind: 'operator_secret', ref: credential.secretRef }
							: { kind: 'none' },
					mutates: peerToolMutates(entry.peer, request.operation),
					reversibility: peerToolReversibility(entry.peer, request.operation),
					approvalSpan: 'once',
				},
				binding: {
					protocol: 'mcp',
					peerId: entry.peer.id,
					endpoint: drafted.terms.endpoint,
					operation: request.operation,
					contractDigest: drafted.terms.fingerprint,
					policyDigest: mcpPolicyDigest(entry, request.operation),
					argumentsDigest: drafted.terms.argumentsHash,
					userId: request.actor.userId,
				},
				risk,
			};
		},

		async verify(binding: ExternalOperationBinding, actor: ExternalOperationActor) {
			const checked = await authority(binding.peerId, binding.operation, binding.userId, actor);
			if (!checked.ok) return checked;
			const { entry } = checked;
			if (new URL(entry.peer.url).href !== binding.endpoint) return { ok: false, reason: 'endpoint_changed' };
			if (mcpPolicyDigest(entry, binding.operation) !== binding.policyDigest) {
				return { ok: false, reason: 'permission_changed' };
			}
			try {
				return await withConnection(connect, entry, undefined, async (connection) => {
					const live = (await listPeerTools(connection)).tools.find((tool) => tool.name === binding.operation);
					if (!live) return { ok: false as const, reason: 'tool_removed' };
					if (live.fingerprint !== binding.contractDigest) return { ok: false as const, reason: 'contract_drift' };
					return { ok: true as const };
				});
			} catch {
				return { ok: false, reason: 'peer_unreachable' };
			}
		},

		async execute(request, binding, signal): Promise<ExternalExecutionResult> {
			const checked = await authority(binding.peerId, binding.operation, binding.userId, request.actor);
			if (!checked.ok) return { outcome: 'refused', delivery: 'not_sent', reason: checked.reason };
			const { entry } = checked;
			if (mcpPolicyDigest(entry, binding.operation) !== binding.policyDigest) {
				return { outcome: 'refused', delivery: 'not_sent', reason: 'permission_changed' };
			}
			let connection: PeerConnection;
			try {
				connection = await connect(entry, signal);
			} catch {
				// The operation's request is only built after the connection; nothing of it left.
				return { outcome: 'failed', delivery: 'not_sent', reason: 'peer_unreachable' };
			}
			try {
				const settled = await callApprovedPeerTool(
					{
						peerId: binding.peerId,
						endpoint: binding.endpoint,
						remoteName: binding.operation,
						fingerprint: binding.contractDigest,
						// The composite policy digest was compared just above; the MCP digest inside it matches by construction.
						permissionDigest: peerPermissionDigest(entry.peer, binding.operation),
						argumentsHash: binding.argumentsDigest,
					},
					{ peer: entry.peer, connection, arguments: request.arguments, signal },
				);
				return {
					outcome: settled.outcome,
					delivery: settled.delivery,
					result: settled.result.text,
					...(settled.reason ? { reason: settled.reason } : {}),
				};
			} finally {
				await connection.close().catch(() => {});
			}
		},
	};
}
