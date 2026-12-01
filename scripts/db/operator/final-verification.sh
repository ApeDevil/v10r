#!/usr/bin/env bash
# final-verification.sh — the operator's final verification for the Stage 8 release (ApeDevil,
# 2026-12-01 §8–§11). Runs on the operator machine, which can reach Neon and Aura; the cloud
# sandbox cannot. Credentials come from the caller's environment (a password manager or a local
# env file sourced into the shell) and are passed to the container BY NAME, never printed,
# logged, committed or written to a file by this script.
#
#   export NEON_API_KEY NEO4J_URI NEO4J_USERNAME NEO4J_PASSWORD   # from the local secure store
#   bash scripts/db/operator/final-verification.sh [--neon] [--aura] [--inventory]
#
# No flag runs --neon and --aura. Each part:
#   --neon       neon-fence-rehearsal.ts on a NEW disposable branch of the named project:
#                direct, pooled and @neondatabase/serverless (HTTP + WebSocket), the privilege
#                fence, rotation, cleanup of that branch only. Production is never connected to.
#   --aura       neo4j-release-check.ts against production Aura, read-only: row 42 probe,
#                SHOW TRANSACTIONS aggregates, constraints and catalog label counts.
#   --inventory  neo4j-reconcile.ts dry run (read-only; also needs NEON_DATABASE_URL_PROD).
# Output: one log per part under ./operator-logs/ (gitignored path of your choosing via
# V10R_OPERATOR_LOG_DIR); the logs hold check names, counts and codes only.
set -euo pipefail

PROJECT=${V10R_NEON_PROJECT:-broad-night-71900850}
PRODUCTION_BRANCH=${V10R_NEON_PRODUCTION_BRANCH:-br-lingering-hat-aghwnu5y}
LOGS=${V10R_OPERATOR_LOG_DIR:-$HOME/v10r-operator-logs}
mkdir -p "$LOGS"
stamp=$(date -u +%Y%m%dT%H%M%SZ)

# Inside the v10r container locally (CLAUDE.md); directly when already inside it.
if command -v podman >/dev/null 2>&1 && podman container exists v10r 2>/dev/null; then
	run() { podman exec -e NEON_API_KEY -e NEO4J_URI -e NEO4J_USERNAME -e NEO4J_PASSWORD \
		-e NEO4J_DATABASE -e NEON_DATABASE_URL_PROD v10r "$@"; }
else
	run() { "$@"; }
fi

parts=("$@")
[ ${#parts[@]} -eq 0 ] && parts=(--neon --aura)
status=0
for part in "${parts[@]}"; do
	case "$part" in
	--neon)
		: "${NEON_API_KEY:?NEON_API_KEY is not set in this shell}"
		echo "== neon: disposable branch of $PROJECT (log: $LOGS/neon-$stamp.log)"
		run bun run scripts/db/operator/neon-fence-rehearsal.ts \
			--project="$PROJECT" --production-branch="$PRODUCTION_BRANCH" 2>&1 | tee "$LOGS/neon-$stamp.log" ||
			status=1
		;;
	--aura)
		: "${NEO4J_URI:?NEO4J_URI is not set in this shell}"
		echo "== aura: read-only release check (log: $LOGS/aura-$stamp.log)"
		run bun run scripts/db/neo4j-release-check.ts 2>&1 | tee "$LOGS/aura-$stamp.log" || status=1
		;;
	--inventory)
		: "${NEON_DATABASE_URL_PROD:?NEON_DATABASE_URL_PROD is not set in this shell}"
		echo "== inventory: graph dry run (log: $LOGS/inventory-$stamp.log)"
		run bun run scripts/db/neo4j-reconcile.ts 2>&1 | tee "$LOGS/inventory-$stamp.log" || status=1
		;;
	*)
		echo "unknown part: $part" >&2
		exit 2
		;;
	esac
done
echo "== done (exit $status); send the logs in $LOGS, they contain no credentials"
exit $status
