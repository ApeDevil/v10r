#!/usr/bin/env bash
#
# deploy-vercel.sh — release the pushed main HEAD through Vercel's own build, for when neither
# maki (`vr dp`) nor a codespace (`vr dc`) is available. Vercel bills that build; the other
# two paths build for free.
#
# vercel.json's ignoreCommand builds production only for a main commit whose message carries
# [deploy]. This pushes one empty commit with that marker onto main: same tree, so what Vercel
# builds is exactly the commit named in the message. It needs git push rights and nothing
# else — no token, no container, no local build.
#
set -euo pipefail
source "$(dirname "$(readlink -f "$0")")/lib.sh"
require_repo

DRY_RUN=0; ASSUME_YES=0
MARKER='[deploy]'

usage() {
	cat <<'EOF_USAGE'
vr deploy-vercel — have Vercel build and release the pushed main HEAD (billed build minutes).

Requires: push rights to main, a clean tree, vercel.json with the [deploy] ignoreCommand.

Flags:
  -n, --dry-run    show the marker commit; push nothing
  -y, --yes        skip the confirmation

Typical run:
  vr dv
EOF_USAGE
}

while [ $# -gt 0 ]; do
	case "$1" in
		-n|--dry-run) DRY_RUN=1 ;;
		-y|--yes)     ASSUME_YES=1 ;;
		-h|--help)    usage; exit 0 ;;
		*)            die "unknown flag: $1 (try -h)" ;;
	esac
	shift
done

confirm() {
	[ "$ASSUME_YES" -eq 1 ] && return 0
	local ans
	read -r -p "$(printf '%s?%s %s [y/N] ' "$C_YEL" "$C_RST" "$1")" ans
	case "$ans" in [yY]|[yY][eE][sS]) return 0 ;; *) return 1 ;; esac
}

grep -qF "$MARKER" "$REPO_ROOT/vercel.json" 2>/dev/null \
	|| die "vercel.json has no $MARKER ignoreCommand — this repo has no Vercel build to ask for."

if ! git diff --quiet || ! git diff --cached --quiet; then
	err "Working tree has uncommitted changes to tracked files:"
	git status --short >&2
	die "Commit or drop them first."
fi

info "Fetching $REMOTE…"
run git fetch --quiet "$REMOTE"
main_sha="$(git rev-parse "$REMOTE/$MAIN_BRANCH")"

if git log -1 --format=%B "$main_sha" | grep -qF "$MARKER"; then
	die "$REMOTE/$MAIN_BRANCH (${main_sha:0:9}) already carries $MARKER — Vercel was asked to build it. Check the project's Deployments."
fi

subject="Release ${main_sha:0:9} through Vercel's build $MARKER"
body="Empty marker commit: its tree is ${main_sha:0:9}'s. vercel.json's ignoreCommand builds production only for a main commit whose message carries the marker."

if [ "$DRY_RUN" -eq 1 ]; then
	ok "[dry-run] Would push onto $REMOTE/$MAIN_BRANCH: $subject"
	exit 0
fi

confirm "Vercel builds ${main_sha:0:9} on its own machine (billed build minutes). Push the marker commit to $MAIN_BRANCH?" \
	|| die "Aborted. Nothing pushed."

marker_sha="$(git commit-tree "$main_sha^{tree}" -p "$main_sha" -m "$subject" -m "$body")"
run git push "$REMOTE" "$marker_sha:refs/heads/$MAIN_BRANCH" \
	|| die "Push refused — $MAIN_BRANCH moved or access is missing. Nothing changed; run again."

if [ "$(git rev-parse --abbrev-ref HEAD)" = "$MAIN_BRANCH" ] \
	&& git merge-base --is-ancestor HEAD "$marker_sha"; then
	run git merge --ff-only --quiet "$marker_sha"
fi
ok "Pushed ${marker_sha:0:9}. Vercel builds it once the commit reaches its Git integration (the GitLab sync)."
info "Watch it in Vercel → the project → Deployments. A canceled build means the marker was not seen."
