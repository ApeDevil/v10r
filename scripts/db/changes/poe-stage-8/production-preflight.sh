#!/usr/bin/env bash
# production-preflight.sh — the ONE consolidated, READ-ONLY production preflight of the Stage 8
# release (release-runbook.md, phase 2). Prepared in Stage 8E; it has NOT been run against
# production. It runs only with ApeDevil's explicit approval for that run.
#
#   bash scripts/db/changes/poe-stage-8/production-preflight.sh <postgres-url> > preflight-report.txt
#
# Optional, supplied by the operator for the same run (never printed):
#   NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD[, NEO4J_DATABASE]   graph timeout + graph inventory
#   A2A_DELEGATION_PEERS                                          the production peer list (row 43)
# A part whose input is missing is reported `unknown`, never as clean.
#
# Read-only by construction: every Postgres statement runs with default_transaction_read_only=on,
# a statement timeout and a lock timeout; the graph statements run with accessMode Read. Output:
# catalog facts, sizes, identifier-free aggregates, violation counts and public pattern ids —
# never document content, titles, embeddings, credentials or log text.
#
# Sections (each answers one question the runbook needs before phase 3):
#   1 schema and migration state          schema-version.preflight.sql
#   2 anomaly and violation counts        each NOT-yet-applied migration's preflight, manifest order
#     (includes M6's obsolete enum values: violation_removed_members_in_use and per-member counts)
#   3 storage headroom                    storage.preflight.sql
#   4 in-flight work                      privilege-fence.drain.sql
#   5 fence, role switch, stale pattern pages, historical pattern identities   release.preflight.sql
#   6 graph execution bound (row 42)     scripts/db/neo4j-release-check.ts
#   7 graph inventory and unresolved categories (row 28)   scripts/db/neo4j-reconcile.ts (dry run)
#   8 A2A peer audience (row 43)          a2a-audience.preflight.ts
set -uo pipefail
URL=${1:?usage: production-preflight.sh <postgres-url>}
DIR=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$DIR/../../../.." && pwd)
export PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=60s -c lock_timeout=5s'
q() { psql -X -v ON_ERROR_STOP=1 -At -F ' = ' "$URL" "$@"; }
unknowns=()

echo "== 1. schema and migration state"
version=$(q -f "$DIR/schema-version.preflight.sql") || { echo "STOP: the schema version could not be read"; exit 2; }
echo "$version"
applied() { grep -q "^$1 = true$" <<<"$version"; }
grep -q '^m1_partial = true$' <<<"$version" && { echo "STOP: M1 is partially applied"; exit 3; }

echo "== 2. anomaly and violation counts (preflights of migrations not yet applied)"
declare -A MARK=([M1]=m1_graph_mirror [M2]=m2_actor_attribution [M3]=m3_ownership_keys [M4]=m4_proposal_owner
	[M5]=m5_registry_digest [M6]=m6_enum_swapped [M7]=m7_triggers [M8]=m8_resource_key [M9]=m9_consent_scopes [M10]=m10_uncertain_lease)
while read -r id file _; do
	[ -z "$id" ] || [[ $id == \#* ]] && continue
	pre="$DIR/${file%.sql}.preflight.sql"
	if applied "${MARK[$id]}"; then echo "-- $id: already applied"; continue; fi
	[ -f "$pre" ] || { echo "-- $id: not applied; no preflight (nothing to inventory)"; continue; }
	echo "-- $id ($(basename "$pre"))"
	q -f "$pre" || { echo "STOP: $id preflight failed"; exit 2; }
done <"$DIR/migrations.manifest"

echo "== 3. storage headroom"
q -f "$DIR/storage.preflight.sql" || exit 2

echo "== 4. in-flight work"
q -f "$DIR/privilege-fence.drain.sql" | tr '|' '=' || exit 2

echo "== 5. fence and role-switch prerequisites, stale pattern pages, historical pattern identities"
retired=$(cd "$ROOT" && bun -e "
	const m = await Bun.file('pattern-library/reconciliation/manifest.json').json();
	const ids = [...new Set(m.entries.filter((e) => e.previousId !== e.target || e.action === 'retire').map((e) => e.previousId))];
	console.log('{' + ids.join(',') + '}');
") || { echo "STOP: the retired pattern ids could not be read"; exit 2; }
q -v retired_ids="$retired" -f "$DIR/release.preflight.sql" || exit 2

echo "== 6. graph execution bound (row 42), transactions, constraints"
if [ -n "${NEO4J_URI:-}" ]; then
	(cd "$ROOT" && bun run scripts/db/neo4j-release-check.ts); rc=$?
	[ $rc = 0 ] || unknowns+=("row 42 graph execution bound: exit $rc (1 fail, 3 unknown, 2 error)")
else
	echo "graph_execution_bound = unknown (NEO4J_URI not supplied)"; unknowns+=("row 42 graph execution bound")
fi

echo "== 7. graph inventory and unresolved categories (row 28; dry run, read-only)"
if [ -n "${NEO4J_URI:-}" ]; then
	# A loopback URL is a rehearsal database (the reconcile script's own --postgres=rehearsal).
	if [[ $URL =~ ^postgres(ql)?://([^@/]*@)?(127\.0\.0\.1|localhost)(:[0-9]+)?/ ]]; then
		(cd "$ROOT" && V10R_REHEARSAL_DATABASE_URL="$URL" bun run scripts/db/neo4j-reconcile.ts --postgres=rehearsal)
	else
		(cd "$ROOT" && NEON_DATABASE_URL_PROD="$URL" bun run scripts/db/neo4j-reconcile.ts)
	fi || unknowns+=("row 28 graph inventory: exit $?")
else
	echo "graph_inventory = unknown (NEO4J_URI not supplied)"; unknowns+=("row 28 graph inventory")
fi

echo "== 8. A2A peer audience (row 43)"
(cd "$ROOT" && bun run scripts/db/changes/poe-stage-8/a2a-audience.preflight.ts) || unknowns+=("row 43 A2A peer audience")

echo "== done"
if [ ${#unknowns[@]} -gt 0 ]; then printf 'UNKNOWN (not a pass): %s\n' "${unknowns[@]}"; fi
echo "Every violation_* above 0, owner anomaly, legacy graph fact, in-flight count above 0 and unknown is decided on, in writing, before phase 3."
