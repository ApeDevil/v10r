#!/usr/bin/env bash
#
# deploy-codespace.sh — `vr dp` for a GitHub Codespace: the same release (gate, production
# build, prebuilt upload of the pushed main HEAD) when maki is out of reach. A codespace has
# no Podman, so every step runs on the codespace itself; .devcontainer/ gives it the pinned
# Bun and Node 22. VERCEL_TOKEN comes from a Codespaces secret, never from the repo.
#
# Order: fast-forward main → lockfile install → gate → production build → upload → stop the
# codespace (it bills core hours while it runs). Any failure stops before the upload, so
# production stays on the previous deploy.
#
set -euo pipefail
source "$(dirname "$(readlink -f "$0")")/lib.sh"

DRY_RUN=0; ASSUME_YES=0; KEEP_RUNNING=0

usage() {
	cat <<'EOF_USAGE'
vr deploy-codespace — gate, build and upload the pushed main HEAD from a GitHub Codespace.

Requires: a codespace of this repo (.devcontainer/), the Codespaces secret VERCEL_TOKEN,
          .vrrc with DEPLOY_MODE=prebuilt + VERCEL_ORG_ID + VERCEL_PROJECT_ID, a clean tree.

Flags:
  -n, --dry-run    gate and build only; upload nothing
  -y, --yes        skip the pre-upload confirmation
  -k, --keep       leave the codespace running afterwards

Typical run (phone, in the codespace terminal):
  vr dc -y
EOF_USAGE
}

while [ $# -gt 0 ]; do
	case "$1" in
		-n|--dry-run) DRY_RUN=1 ;;
		-y|--yes)     ASSUME_YES=1 ;;
		-k|--keep)    KEEP_RUNNING=1 ;;
		-h|--help)    usage; exit 0 ;;
		*)            die "unknown flag: $1 (try -h)" ;;
	esac
	shift
done

[ "${CODESPACES:-}" = "true" ] \
	|| die "vr deploy-codespace runs inside a GitHub Codespace. On maki: vr dp."
[ -n "${VERCEL_TOKEN:-}" ] \
	|| die "VERCEL_TOKEN is not set — add it as a Codespaces secret for this repository (github.com/settings/codespaces), then stop and start the codespace."
require_deploy_env

confirm() {
	[ "$ASSUME_YES" -eq 1 ] && return 0
	local ans
	read -r -p "$(printf '%s?%s %s [y/N] ' "$C_YEL" "$C_RST" "$1")" ans
	case "$ans" in [yY]|[yY][eE][sS]) return 0 ;; *) return 1 ;; esac
}

bun_pin="$(sed -n 's/.*"packageManager": *"bun@\([^"]*\)".*/\1/p' package.json)"
bun_here="$(bun --version 2>/dev/null || true)"
[ "$bun_here" = "$bun_pin" ] \
	|| die "bun ${bun_here:-missing}, package.json pins $bun_pin — run: bash scripts/vr/codespace-create.sh"

if ! git diff --quiet || ! git diff --cached --quiet; then
	err "Working tree has uncommitted changes to tracked files:"
	git status --short >&2
	die "Production must equal a commit — use a fresh codespace, or commit elsewhere first."
fi

info "Fetching $REMOTE…"
run git fetch --quiet "$REMOTE"
main_sha="$(git rev-parse "$REMOTE/$MAIN_BRANCH")"
if [ "$(git rev-parse HEAD)" != "$main_sha" ] \
	&& [ "$(git rev-parse --abbrev-ref HEAD)" = "$MAIN_BRANCH" ] \
	&& git merge-base --is-ancestor HEAD "$main_sha"; then
	info "$MAIN_BRANCH is behind $REMOTE/$MAIN_BRANCH — fast-forwarding."
	run git merge --ff-only --quiet "$main_sha"
fi
head_sha="$(git rev-parse HEAD)"
[ "$head_sha" = "$main_sha" ] \
	|| die "HEAD (${head_sha:0:9}) is not $REMOTE/$MAIN_BRANCH (${main_sha:0:9}) — git switch $MAIN_BRANCH, then run again."

if [ ! -f .env ]; then
	run cp .env.placeholder .env
fi

heap="$(sed -n 's/.*NODE_OPTIONS=\(--max-old-space-size=[0-9]*\).*/\1/p' compose.yaml)"
case " ${NODE_OPTIONS:-} " in
	*" $heap "*) ;;
	*) export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }$heap" ;;
esac
export GIT_SHA="${head_sha:0:7}"

info "Install: bun install --frozen-lockfile"
run bun install --frozen-lockfile

if grep -q '"validate:deploy"' package.json; then
	gate=validate:deploy
else
	gate=validate
fi
info "Gate: bun run $gate"
run bun run "$gate" \
	|| die "Gate failed on ${head_sha:0:9} — nothing built or uploaded; production unchanged."

info "Build: bun run build (prebuilt output for deploy)"
build_env=(NODE_ENV=production VERCEL=1 VERCEL_ENV=production "VERCEL_GIT_COMMIT_SHA=$head_sha")
if [ -n "${R2_CDN_BASE_URL:-}" ]; then
	build_env+=("R2_CDN_BASE_URL=$R2_CDN_BASE_URL")
fi
run env "${build_env[@]}" bun run build \
	|| die "Build failed on ${head_sha:0:9} — nothing uploaded; production unchanged."
ok "Built ${head_sha:0:9}."

if [ "$DRY_RUN" -eq 1 ]; then
	ok "[dry-run] Build output is in place; nothing uploaded."
	exit 0
fi

confirm "Deploy ${head_sha:0:9} to production?" || die "Aborted before upload. Nothing changed."

info "Deploy: bun run deploy (prebuilt → production)"
run env "VERCEL_ORG_ID=$VERCEL_ORG_ID" "VERCEL_PROJECT_ID=$VERCEL_PROJECT_ID" \
	"VERCEL_GIT_COMMIT_SHA=$head_sha" bun run deploy \
	|| die "Upload failed — production unchanged. Fix and re-run: vr dc"
ok "Deployed ${head_sha:0:9} to production."

if [ "$KEEP_RUNNING" -eq 0 ] && [ -n "${CODESPACE_NAME:-}" ]; then
	info "Stopping this codespace (it bills core hours while it runs)…"
	gh codespace stop -c "$CODESPACE_NAME" \
		|| warn "Could not stop it from here — stop it at https://github.com/codespaces"
fi
