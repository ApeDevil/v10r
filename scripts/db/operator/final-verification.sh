#!/usr/bin/env bash
# final-verification.sh — the operator's final verification for the Stage 8 release (ApeDevil,
# 2026-12-01 §8–§11). Runs on the operator machine, which can reach Neon and Aura; the cloud
# sandbox cannot. Credentials are never printed, logged, committed or written to a file by this
# script or the scripts it runs.
#
#   bash scripts/db/operator/final-verification.sh [--neon] [--aura] [--inventory]
#
# Credentials: the repo's `.env` (Bun loads it, quotes stripped, as for the dev server), or the
# same names exported in this shell, which win.
#
# No flag runs --neon and --aura. Each part:
#   --neon       neon-fence-rehearsal.ts on a NEW disposable branch of the named project:
#                direct, pooled and @neondatabase/serverless (HTTP + WebSocket), the privilege
#                fence, rotation, cleanup of that branch only. Production is never connected to.
#   --aura       neo4j-release-check.ts against production Aura, read-only: row 42 probe,
#                SHOW TRANSACTIONS aggregates, constraints and catalog label counts.
#   --inventory  neo4j-reconcile.ts dry run (read-only; also needs NEON_DATABASE_URL_PROD).
#   --step1-plan   production-step1.ts read-only plan (runbook phase 4 step 1).
#   --step1-apply  production-step1.ts --apply: PRODUCTION role, preview database, Vercel env split.
#                  Needs its own authorization; also VERCEL_TOKEN.
#   --window [--from=<stage>]   production-window.ts --part=open: runbook phase 4 steps 2–12 on
#                  PRODUCTION (freeze, credential retirement, endpoint restart, Aura, fence, drain,
#                  recovery point, Variant B migrations). Needs its own authorization;
#                  NEON_API_KEY = the NEW operator key, NEON_API_KEY_RETIRED = the previous one.
#   --window-close --ship=<sha> production-window.ts --part=close: after the deploy, fence close,
#                  compatibility checks, then the read-only graph inventory.
#   --graph-unowned  graph-unowned.ts: read-only classification of the unowned graph nodes
#                  (label sets, property names, relationships, document ids; never values).
#   --final-reconcile [--from=<step>]  final-reconciliation.ts --stage=reconcile: the authorized
#                  final closure (graph backup, orphan sweep, legacy subgraph removal, rebuild of
#                  the six text documents, docs regeneration, mirror states, final inventory).
#                  Writes a scoped graph recovery copy to ~/v10r-operator-recovery (mode 600).
#   --final-writers  final-reconciliation.ts --stage=writers: new CRON_SECRET, redeploy of the
#                  same source, one authorized job.
#   --final-acceptance [--proposal=<id>]  final-reconciliation.ts --stage=acceptance (phase 9).
# Output: one log per part under ~/v10r-operator-logs/ (or V10R_OPERATOR_LOG_DIR); the logs hold
# check names, counts and codes only.
set -euo pipefail

PROJECT=${V10R_NEON_PROJECT:-broad-night-71900850}
PRODUCTION_BRANCH=${V10R_NEON_PRODUCTION_BRANCH:-br-lingering-hat-aghwnu5y}
LOGS=${V10R_OPERATOR_LOG_DIR:-$HOME/v10r-operator-logs}
mkdir -p "$LOGS"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
RECOVERY=${V10R_RECOVERY_DIR:-$HOME/v10r-operator-recovery}

# Locally (CLAUDE.md) everything runs in the v10r image: a THROWAWAY container (`podman run --rm`)
# with the repo and its node_modules volume, never the running dev container. Names exported in
# this shell are passed BY NAME (`-e NAME`); Bun reads the rest from the mounted `.env`.
NAMES=(NEON_API_KEY NEON_API_KEY_RETIRED VERCEL_TOKEN NEO4J_URI NEO4J_USERNAME NEO4J_PASSWORD NEO4J_DATABASE NEON_DATABASE_URL_PROD)
if command -v podman >/dev/null 2>&1 && podman image exists v10r 2>/dev/null; then
	envs=()
	for name in "${NAMES[@]}"; do [ -n "${!name:-}" ] && envs+=(-e "$name"); done
	modules=${V10R_NODE_MODULES_VOLUME:-v10r_node_modules}
	# run [--psql] <command…>: --psql adds the PostgreSQL client (the dev image has none).
	run() {
		local setup=':'
		if [ "$1" = --psql ]; then
			setup='apt-get update -qq >/dev/null && apt-get install -y -qq --no-install-recommends postgresql-client >/dev/null'
			shift
		fi
		mkdir -p -m 700 "$RECOVERY"
		podman run --rm "${envs[@]}" -v "$PWD:/app" -v "$modules:/app/node_modules" -v "$RECOVERY:/recovery" -w /app v10r \
			sh -c "$setup && exec \"\$@\"" sh "$@"
	}
	# has <NAME>: set and non-empty inside that container (the value is never printed).
	has() {
		podman run --rm "${envs[@]}" -v "$PWD:/app:ro" -w /app v10r \
			bun -e "process.exit(process.env['$1'] ? 0 : 1)"
	}
else
	run() {
		[ "$1" = --psql ] && shift
		mkdir -p -m 700 "$RECOVERY"
		V10R_RECOVERY_DIR="$RECOVERY" "$@"
	}
	has() { bun -e "process.exit(process.env['$1'] ? 0 : 1)"; }
fi
need() {
	for name in "$@"; do
		has "$name" || { echo "$name is not set: put it in .env or export it in this shell" >&2; exit 2; }
	done
}

parts=()
options=()
for arg in "$@"; do
	case "$arg" in
	--from=* | --ship=* | --proposal=*) options+=("$arg") ;;
	*) parts+=("$arg") ;;
	esac
done
[ ${#parts[@]} -eq 0 ] && parts=(--neon --aura)
status=0
for part in "${parts[@]}"; do
	case "$part" in
	--neon)
		need NEON_API_KEY
		echo "== neon: disposable branch of $PROJECT (log: $LOGS/neon-$stamp.log)"
		run --psql bun run scripts/db/operator/neon-fence-rehearsal.ts \
			--project="$PROJECT" --production-branch="$PRODUCTION_BRANCH" 2>&1 | tee "$LOGS/neon-$stamp.log" ||
			status=1
		;;
	--aura)
		need NEO4J_URI NEO4J_USERNAME NEO4J_PASSWORD
		echo "== aura: read-only release check (log: $LOGS/aura-$stamp.log)"
		run bun run scripts/db/neo4j-release-check.ts 2>&1 | tee "$LOGS/aura-$stamp.log" || status=1
		;;
	--step1-plan | --step1-apply)
		need NEON_API_KEY NEON_DATABASE_URL_PROD
		[ "$part" = --step1-apply ] && need VERCEL_TOKEN
		echo "== production step 1 (${part#--step1-}) (log: $LOGS/step1-$stamp.log)"
		run --psql bun run scripts/db/operator/production-step1.ts $([ "$part" = --step1-apply ] && echo --apply) 2>&1 |
			tee -a "$LOGS/step1-$stamp.log" || status=1
		;;
	--window | --window-close)
		need NEON_API_KEY NEON_API_KEY_RETIRED NEON_DATABASE_URL_PROD VERCEL_TOKEN NEO4J_URI NEO4J_USERNAME NEO4J_PASSWORD
		window_part=open
		[ "$part" = --window-close ] && window_part=close
		echo "== production window ($window_part) (log: $LOGS/window-$window_part-$stamp.log)"
		run --psql bun run scripts/db/operator/production-window.ts --part=$window_part ${options[@]+"${options[@]}"} 2>&1 |
			tee -a "$LOGS/window-$window_part-$stamp.log" || status=1
		;;
	--graph-unowned)
		need VERCEL_TOKEN NEO4J_URI NEO4J_USERNAME
		echo "== graph-unowned: read-only classification (log: $LOGS/graph-unowned-$stamp.log)"
		run bun run scripts/db/operator/graph-unowned.ts 2>&1 | tee "$LOGS/graph-unowned-$stamp.log" || status=1
		;;
	--final-reconcile | --final-writers | --final-acceptance)
		need NEON_API_KEY VERCEL_TOKEN
		# The checkout must carry the deployed application tree (only the operator scripts differ).
		ship=283e3621b1f4c89466b451002d49828c0f91beb8
		git cat-file -e "$ship^{commit}" 2>/dev/null || git fetch -q origin main
		if ! git diff --quiet "$ship" -- . ':(exclude)scripts/db/operator'; then
			echo "this checkout differs from the shipped tree $ship outside scripts/db/operator: stop" >&2
			git diff --stat "$ship" -- . ':(exclude)scripts/db/operator' | tail -5 >&2
			exit 2
		fi
		stage=${part#--final-}
		[ "$stage" = reconcile ] || [ "$stage" = writers ] || stage=acceptance
		echo "== final $stage (log: $LOGS/final-$stage-$stamp.log)"
		run --psql bun run scripts/db/operator/final-reconciliation.ts --stage=$stage ${options[@]+"${options[@]}"} 2>&1 |
			tee -a "$LOGS/final-$stage-$stamp.log" || status=1
		;;
	--inventory)
		need NEON_DATABASE_URL_PROD NEO4J_URI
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
