#!/usr/bin/env bash
# release-candidate.sh — pin a release candidate and print the facts that must correspond across
# the reviewed tree, the validated tree, the built deployment, the migrations, the evidence
# projection and the registry digest (release-runbook.md, phase 1). Read-only; no network.
#
#   bash scripts/db/changes/poe-stage-8/release-candidate.sh [<ref>]        # default HEAD
#
# A commit SHA changes when the branch is squashed into main; the TREE does not. The candidate is
# therefore pinned by its tree: the squash commit on main must have the same `tree` as the
# reviewed branch head, and the deployment must report that main commit. Output is stable text, so
# two runs (reviewed head, squash commit) can be compared with diff; only the `commit` line differs.
set -euo pipefail
REF=${1:-HEAD}
ROOT=$(git rev-parse --show-toplevel)
D=scripts/db/changes/poe-stage-8
commit=$(git -C "$ROOT" rev-parse "$REF^{commit}")
echo "commit = $commit"
echo "tree = $(git -C "$ROOT" rev-parse "$REF^{tree}")"
# Migrations: the declared sequence and every file the release runs or reads, by content.
echo "migration_manifest = $(git -C "$ROOT" rev-parse "$REF:$D/migrations.manifest")"
git -C "$ROOT" show "$REF:$D/migrations.manifest" | awk '!/^#/ && NF {print $1, $2}' | while read -r id file; do
	echo "migration $id $file = $(git -C "$ROOT" rev-parse "$REF:$D/$file")"
done
for f in $(git -C "$ROOT" ls-tree --name-only "$REF" "$D/" | grep -E '\.(preflight|verify)\.sql$|privilege-fence\.|runtime-role\.|owner-sessions\.|deferred-drift|production-preflight\.sh$|release\.preflight\.sql$' | sort); do
	echo "release_file $(basename "$f") = $(git -C "$ROOT" rev-parse "$REF:$f")"
done
# Registry and its generated evidence projection: the projection names the digest it was built from.
registry_digest=$(git -C "$ROOT" show "$REF:pattern-library/registry.json" | (cd "$ROOT" && bun -e "
	import { registryDigest } from './pattern-library/registry-digest.ts';
	console.log(registryDigest(JSON.parse(await Bun.stdin.text())));"))
projection_digest=$(git -C "$ROOT" show "$REF:pattern-library/evidence/verification-projection.json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["registry"])')
echo "registry_digest = $registry_digest"
echo "projection_registry_digest = $projection_digest"
echo "verification_ledger = $(git -C "$ROOT" rev-parse "$REF:pattern-library/evidence/verification-ledger.json")"
echo "verification_projection = $(git -C "$ROOT" rev-parse "$REF:pattern-library/evidence/verification-projection.json")"
for g in mcp/server.bundle.js mcp/public-excerpts.snapshot.json docs/pattern-library skills; do
	if git -C "$ROOT" cat-file -e "$REF:$g" 2>/dev/null; then echo "generated $g = $(git -C "$ROOT" rev-parse "$REF:$g")"; else echo "generated $g = MISSING"; fi
done
[ "$registry_digest" = "$projection_digest" ] && echo "correspondence: projection built from this registry" ||
	{ echo "correspondence: FAILED — the evidence projection names another registry"; exit 1; }
