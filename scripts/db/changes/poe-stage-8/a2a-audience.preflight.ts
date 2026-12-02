/**
 * The A2A delegation peers' audience as the deployment would read it (row 43; runbook phase 2).
 * Read-only and offline: it parses the value the operator supplies in `A2A_DELEGATION_PEERS`
 * (copied from the production environment by the operator, never by an agent) with the
 * application's own parser, and prints counts only — no origin, label or secret reference.
 *
 *   A2A_DELEGATION_PEERS='…' bun run scripts/db/changes/poe-stage-8/a2a-audience.preflight.ts
 *
 * Unset prints `a2a_configuration = unknown` (not supplied), never "no peers".
 */
import { A2A_DELEGATION_PEERS_ENV, parseDelegationPeers } from '../../../../src/lib/server/a2a/delegation-directory';

const raw = process.env[A2A_DELEGATION_PEERS_ENV];
if (raw === undefined) {
	console.log('a2a_configuration = unknown (A2A_DELEGATION_PEERS not supplied)');
	process.exit(3);
}
const listed = (() => {
	try {
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.length : 0;
	} catch {
		return 0;
	}
})();
const peers = parseDelegationPeers(raw);
console.log(`a2a_peers_listed = ${listed}`);
console.log(`a2a_peers_admitted = ${peers.length}`);
console.log(`a2a_peers_dropped = ${listed - peers.length}`);
console.log(`a2a_peers_admin_only = ${peers.filter((p) => p.audience !== 'user').length}`);
console.log(`a2a_peers_audience_user = ${peers.filter((p) => p.audience === 'user').length}`);
console.log(`a2a_peers_without_explicit_audience = ${peers.filter((p) => p.audience === undefined).length}`);
