#!/usr/bin/env bash
# production-preflight.sh — the READ-ONLY step 1 of the Stage 8 release procedure.
#
#   bash scripts/db/changes/poe-stage-8/production-preflight.sh <postgres-url> > preflight-report.txt
#
# Runs ONLY with ApeDevil's explicit operational approval for that run (release-checklist.md,
# step 1). It writes nothing: every statement runs with default_transaction_read_only=on and a
# statement timeout, and every query returns catalog facts, sizes, identifiers-free aggregates and
# violation counts — never document content, titles, embeddings, credentials or log text.
#
# Order: the schema version first (which migrations the database already carries), then the
# preflight of each migration NOT yet applied (each inspects the schema its migration starts
# from), then storage headroom. The graph inventory is separate and schema-aware:
#   bun run scripts/db/neo4j-reconcile.ts            (dry run; pre-M1 it reports graph state UNKNOWN)
set -euo pipefail
URL=${1:?usage: production-preflight.sh <postgres-url>}
DIR=$(cd "$(dirname "$0")" && pwd)
export PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=60s -c lock_timeout=5s'
q() { psql -X -v ON_ERROR_STOP=1 -At -F ' = ' "$URL" -f "$1"; }

echo "== schema version"
version=$(q "$DIR/schema-version.preflight.sql")
echo "$version"
applied() { grep -q "^$1 = true$" <<<"$version"; }
grep -q '^m1_partial = true$' <<<"$version" && { echo "STOP: M1 is partially applied"; exit 3; }

declare -A MARK=([01]=m1_graph_mirror [02]=m2_actor_attribution [04]=m4_proposal_owner [05]=m5_registry_digest [06]=m6_enum_swapped [08]=m8_resource_key [09]=m9_consent_scopes)
for f in "$DIR"/0*.preflight.sql; do
	n=$(basename "$f" | cut -c1-2)
	if applied "${MARK[$n]}"; then echo "== $(basename "$f"): migration already applied, skipped"; continue; fi
	echo "== $(basename "$f")"
	q "$f"
done
echo "== storage headroom"
q "$DIR/storage.preflight.sql"
echo "== done: any violation_* above 0 is decided on, in writing, before step 2"
