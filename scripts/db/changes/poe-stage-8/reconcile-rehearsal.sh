#!/usr/bin/env bash
# reconcile-rehearsal.sh — the neo4j-reconcile procedure end to end on DISPOSABLE local stores:
# a migrated rehearsal Postgres (rehearse-changes.sh with REHEARSAL_KEEP=1) and a local Neo4j 5
# behind the Query API. One fixture per category, then: dry run, refused stale digest, apply,
# verification, idempotent re-run, interrupted run and resume, legacy purge.
#
#   V10R_REHEARSAL_DATABASE_URL=postgres://postgres@127.0.0.1:55432/<kept db> \
#   NEO4J_URI=http://127.0.0.1:7474 bash scripts/db/changes/poe-stage-8/reconcile-rehearsal.sh
#
# Loopback only, both stores. Synthetic data only.
set -euo pipefail
PG=${V10R_REHEARSAL_DATABASE_URL:?loopback rehearsal Postgres}
NEO=${NEO4J_URI:?loopback Neo4j}
[[ $PG =~ ^postgres(ql)?://([^@/]*@)?(127\.0\.0\.1|localhost)(:[0-9]+)?/ ]] || { echo "Postgres must be loopback" >&2; exit 2; }
[[ $NEO =~ ^https?://(127\.0\.0\.1|localhost)(:[0-9]+)?$ ]] || { echo "Neo4j must be loopback" >&2; exit 2; }
ROOT=$(git rev-parse --show-toplevel)
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
export NEO4J_USERNAME=neo4j NEO4J_PASSWORD=rehearsal
cy() { curl -sf -X POST "$NEO/db/neo4j/query/v2" -H 'Content-Type: application/json' -d "$(jq -n --arg s "$1" '{statement: $s}')" >/dev/null; }
count() { curl -sf -X POST "$NEO/db/neo4j/query/v2" -H 'Content-Type: application/json' -d "$(jq -n --arg s "$1" '{statement: $s}')" | jq -r '.data.values[0][0]'; }
run() { bun run "$ROOT/scripts/db/neo4j-reconcile.ts" --postgres=rehearsal "$@"; }

echo "== fixtures"
psql -q -v ON_ERROR_STOP=1 "$PG" <<'SQL'
DELETE FROM retrieval.document WHERE id LIKE 'doc_r_%';
INSERT INTO retrieval.document (id, user_id, title, source, status, content_hash, graph_mirror, deleted_at, graph_write_lease_until, total_tokens) VALUES
	('doc_r_valid',    'usr_1', 't', 'upload', 'ready',      'h', 'written',         NULL,  NULL, 300),
	('doc_r_retired',  'usr_1', 't', 'upload', 'ready',      'h', 'pending_removal', now(), NULL, 300),
	('doc_r_desk',     'usr_1', 't', 'desk',   'ready',      'h', 'skipped',         NULL,  NULL, 300),
	('doc_r_mismatch', 'usr_2', 't', 'upload', 'ready',      'h', 'written',         NULL,  NULL, 300),
	('doc_r_inflight', 'usr_1', 't', 'upload', 'processing', 'h', 'writing',         NULL,  now() + interval '5 minutes', 300),
	('doc_r_stalled',  'usr_1', 't', 'upload', 'ready',      'h', 'writing',         NULL,  NULL, 300),
	('doc_r_legacy',   'usr_1', 't', 'upload', 'ready',      'h', NULL,              NULL,  NULL, 700);
SQL
cy 'MATCH (n) WHERE n.ownerId IN ["usr_1", "usr_2"] OR n.rehearsal = true DETACH DELETE n'
cy 'MATCH (n:Technology {name: "rehearsal-catalog"}) DETACH DELETE n'
cy 'CREATE (:Technology {name: "rehearsal-catalog"})'
cy 'UNWIND ["doc_r_valid", "doc_r_retired", "doc_r_desk", "doc_r_mismatch", "doc_r_inflight", "doc_r_absent", "doc_r_legacy"] AS d
    CREATE (:Chunk {pgId: "c_" + d, documentId: d, ownerId: "usr_1", level: "paragraph"})'
cy 'MATCH (c:Chunk {ownerId: "usr_1"}) WHERE c.documentId <> "doc_r_legacy"
    MERGE (e:Entity {name: "E_" + c.documentId, ownerId: "usr_1"})
    SET e.sourceDocumentIds = [c.documentId], e.sourceTypes = ["t"], e.sourceDescriptions = ["d"]
    MERGE (c)-[:MENTIONS]->(e)'
cy 'MATCH (a:Entity {name: "E_doc_r_valid", ownerId: "usr_1"}), (b:Entity {name: "E_doc_r_retired", ownerId: "usr_1"})
    CREATE (a)-[:RELATED_TO {type: "rel", sourceDocumentIds: ["doc_r_retired"], sourceWeights: [0.5], weight: 0.5}]->(b)'
# Legacy: facts without provenance, one mentioned by a live chunk, one by nothing, one edge.
cy 'MATCH (c:Chunk {pgId: "c_doc_r_legacy"})
    CREATE (c)-[:MENTIONS]->(l:Entity {name: "Legacy", ownerId: "usr_1", description: "legacy"})
    CREATE (:Entity {name: "LegacyLoose", ownerId: "usr_1"})
    WITH l MATCH (v:Entity {name: "E_doc_r_valid"}) CREATE (l)-[:RELATED_TO {type: "old", weight: 1.0}]->(v)'
# Malformed provenance and an unowned node.
cy 'CREATE (:Entity {name: "Bad", ownerId: "usr_1", sourceDocumentIds: ["doc_r_valid"], sourceTypes: []})'
cy 'CREATE (:Entity {name: "Unowned", rehearsal: true})'

echo "== 1. dry run (read-only)"
run > $OUT/dry.json 2>$OUT/dry.err || true
cat $OUT/dry.err
DIGEST=$(jq -r .digest $OUT/dry.json)
jq -c '{removals: [.removals[] | [.documentId, .reason]], ownerMismatches: [.ownerMismatches[].documentId], inFlight: [.inFlight[].documentId], legacy, malformed, unowned, stalledWrites, rebuildCandidates, unresolved}' $OUT/dry.json

echo "== 2. a stale digest is refused"
run --apply --expect=0000 2>&1 | tail -1 || true

echo "== 3. interrupted apply, then resume"
# Simulate an interruption: remove only the first listed document by hand, as a killed run would.
first=$(jq -r '.removals[0].documentId' $OUT/dry.json)
cy "MATCH (c:Chunk {documentId: \"$first\", ownerId: \"usr_1\"}) DETACH DELETE c"
run --apply --expect="$DIGEST" 2>&1 | tail -1 || true
run > $OUT/dry2.json 2>/dev/null || true
DIGEST2=$(jq -r .digest $OUT/dry2.json)
echo "new digest after the interruption differs: $([ "$DIGEST" != "$DIGEST2" ] && echo yes || echo no)"

echo "== 4. apply the reviewed plan"
set +e
run --apply --expect="$DIGEST2" > $OUT/after.json 2>$OUT/after.err
echo "exit $?"
set -e
tail -1 $OUT/after.err
jq -c '{removals: .removals, unresolved}' $OUT/after.json
echo "catalog node kept: $(count 'MATCH (n:Technology {name: "rehearsal-catalog"}) RETURN count(n)')"
echo "owner-mismatch graph kept: $(count 'MATCH (c:Chunk {documentId: "doc_r_mismatch"}) RETURN count(c)')"
echo "in-flight graph kept: $(count 'MATCH (c:Chunk {documentId: "doc_r_inflight"}) RETURN count(c)')"
echo "valid graph kept: $(count 'MATCH (e:Entity {name: "E_doc_r_valid"}) RETURN count(e)')"

echo "== 5. idempotent: a new dry run plans no removal"
run > $OUT/dry3.json 2>/dev/null || true
jq -c '{removals: (.removals | length), unresolved}' $OUT/dry3.json

echo "== 6. legacy purge (reviewed separately)"
run --purge-legacy > $OUT/legacy.json 2>/dev/null || true
jq -c '{legacy, expected: {legacyEntities: .expected.legacyEntities, legacyRelationships: .expected.legacyRelationships}}' $OUT/legacy.json
set +e
run --purge-legacy --apply --expect="$(jq -r .digest $OUT/legacy.json)" > $OUT/legacy-after.json 2>$OUT/legacy-after.err
echo "exit $?"
set -e
tail -1 $OUT/legacy-after.err
jq -c '{legacy, unresolved}' $OUT/legacy-after.json
echo "legacy entities left: $(count 'MATCH (n:Entity {ownerId: "usr_1"}) WHERE n.sourceDocumentIds IS NULL RETURN count(n)')"
