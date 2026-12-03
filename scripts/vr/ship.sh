#!/usr/bin/env bash
#
# ship.sh — gate + promote the current branch toward main. The push is the deploy,
# unless the repo's .vrrc sets DEPLOY_MODE=prebuilt — then `--deploy` (vr sl) builds
# in the container after the gate and uploads the Build Output after the push.
#
# Branch-aware (decides what to do from where you stand):
#   feature branch  →  squash into dev, validate, fast-forward main, push, delete branch (local + remote)
#   dev             →  validate dev, fast-forward main, push (no squash)
#   main            →  refused
#
# A repo whose .vrrc sets PROMOTION=conversation (v10r) has no train: main moves only when
# Claude squashes a branch into it once ApeDevil and Claude agree it works (docs/stack/ops/shipping.md). There `vr ship`
# runs the same gate on the feature branch and pushes that branch alone — never dev, never main.
#
# The gate runs inside the repo's container against the *merged* state, so main is
# always provably equal to a tested commit: `bun run validate`, then
# `bun run validate:build` — a production build and the perf ratchet scored against
# it. The second leg is not optional: two deploys failed on build-only breakage the
# plain gate cannot see, and a heavy import is invisible in review. Nothing is pushed
# unless both pass; on failure the local merge is rolled back.
#
set -euo pipefail
source "$(dirname "$(readlink -f "$0")")/lib.sh"
require_repo

DRY_RUN=0; KEEP_BRANCH=0; ASSUME_YES=0; DEPLOY_LOCAL=0; MSG=""

usage() {
	cat <<'EOF'
vr ship — gate + promote the current branch toward main (the push is the deploy).
          The gate is `bun run validate` followed by `bun run validate:build`
          (production build + perf ratchet); both must pass.
vr sl   — the same train with --deploy: build in the container after the gate and
          upload the Build Output after the push (repos with DEPLOY_MODE=prebuilt).

Branch-aware:
  feature branch   squash into dev, validate, fast-forward main, push, delete branch (local + remote)
  dev              validate dev, fast-forward main, push (no squash)
  main             refused

  With .vrrc PROMOTION=conversation: gate the feature branch, push only that branch;
  main moves when Claude ships it (refused on dev/main; --deploy, --keep, message ignored).

Flags:
  -n, --dry-run    merge + gate, then roll back and push nothing
      --keep       keep the feature branch (local + remote) after a successful ship
  -y, --yes        skip the pre-push confirmation
      --deploy     prebuilt deploy (what `vr sl` passes); needs .vrrc DEPLOY_MODE=prebuilt + VERCEL_TOKEN
  [message]        squash commit message (default: the feature branch name)
EOF
}

while [ $# -gt 0 ]; do
	case "$1" in
		-n|--dry-run) DRY_RUN=1 ;;
		--keep)       KEEP_BRANCH=1 ;;
		-y|--yes)     ASSUME_YES=1 ;;
		--deploy)     DEPLOY_LOCAL=1 ;;
		-h|--help)    usage; exit 0 ;;
		--)           shift; break ;;
		-*)           die "unknown flag: $1 (try -h)" ;;
		*)            MSG="$1" ;;
	esac
	shift
done

# Fail before anything moves: a missing token must not be discovered after the merge.
if [ "$DEPLOY_LOCAL" -eq 1 ]; then
	require_deploy_env
fi

confirm() {
	[ "$ASSUME_YES" -eq 1 ] && return 0
	local ans
	read -r -p "$(printf '%s?%s %s [y/N] ' "$C_YEL" "$C_RST" "$1")" ans
	case "$ans" in [yY]|[yY][eE][sS]) return 0 ;; *) return 1 ;; esac
}

# `|| return 1` on each leg, not `set -e`: a function called as an `if` condition has
# errexit suspended inside it, so without the guard a failed validate would fall through
# to the build and the gate would report the build's verdict as its own.
gate() {
	info "Gate 1/2: bun run validate"
	run_validate || return 1
	info "Gate 2/2: bun run validate:build (production build + perf ratchet)"
	run_validate_build || return 1
}

build_local() {
	info "Build: bun run build (prebuilt output for deploy)"
	run_build_prebuilt
}

# After the push. A failure here leaves main pushed and production untouched — say so.
deploy_local() {
	info "Deploy: bun run deploy (prebuilt → production)"
	run_deploy_prebuilt \
		|| die "$MAIN_BRANCH is pushed but production was NOT updated — retry with: vr deploy"
	ok "Deployed $(git rev-parse --short HEAD) to production."
}

# What the push means for production, for the confirm prompt and the closing line.
push_consequence() {
	if [ "$DEPLOY_LOCAL" -eq 1 ]; then
		printf '%s' "then deploy the prebuilt output to production"
	elif [ "$DEPLOY_MODE" = "prebuilt" ]; then
		printf '%s' "production will NOT change — this repo deploys via vr sl / vr deploy"
	else
		printf '%s' "Vercel will deploy"
	fi
}

after_push() {
	if [ "$DEPLOY_LOCAL" -eq 1 ]; then
		deploy_local
	elif [ "$DEPLOY_MODE" = "prebuilt" ]; then
		warn "Pushed. Production NOT deployed — run 'vr deploy' (or ship with 'vr sl')."
	else
		ok "Vercel is deploying."
	fi
}

promote_main() {
	run git checkout "$MAIN_BRANCH"
	run git pull --ff-only "$REMOTE" "$MAIN_BRANCH"
	if ! git merge --ff-only "$DEV_BRANCH"; then
		run git checkout "$DEV_BRANCH"
		die "$MAIN_BRANCH can't fast-forward to $DEV_BRANCH (history diverged). Nothing pushed; $DEV_BRANCH holds the validated commit — reconcile $MAIN_BRANCH by hand."
	fi
}

push_refs() {
	if [ "$DRY_RUN" -eq 1 ]; then
		warn "[dry-run] would push: git push --atomic $REMOTE $DEV_BRANCH $MAIN_BRANCH ($(push_consequence))"
		return 0
	fi
	confirm "Push $DEV_BRANCH + $MAIN_BRANCH to $REMOTE? ($(push_consequence))" || {
		run git checkout "$DEV_BRANCH"
		die "Aborted before push. Local merge stands; undo with: git reset --hard $REMOTE/$DEV_BRANCH"
	}
	run git push --atomic "$REMOTE" "$DEV_BRANCH" "$MAIN_BRANCH"
}

cleanup_branch() {
	local feature="$1"
	[ "$KEEP_BRANCH" -eq 1 ] && { info "Keeping branch '$feature' (--keep)."; return 0; }
	# A squash commit is not a descendant of the feature branch, so git treats the
	# branch as "unmerged" — force-delete (-D) is the correct cleanup here.
	run git branch -D "$feature"
	# Solo-dev feature branches are usually local-only, but if this one was ever
	# pushed, drop the remote copy too so it doesn't orphan. Best-effort: the ship
	# already landed, so a failed remote delete only warns.
	if git ls-remote --exit-code --heads "$REMOTE" "$feature" >/dev/null 2>&1; then
		run git push "$REMOTE" --delete "$feature" \
			|| warn "Couldn't delete '$feature' on $REMOTE — remove it by hand."
	fi
}

full_train() {
	local feature="$1"
	local msg="${MSG:-$feature}"
	info "Train: $feature → $DEV_BRANCH → $MAIN_BRANCH   (squash message: \"$msg\")"

	run git checkout "$DEV_BRANCH"
	run git pull --ff-only "$REMOTE" "$DEV_BRANCH"
	local pre_dev; pre_dev="$(git rev-parse HEAD)"

	if ! git merge --squash "$feature"; then
		run git reset --hard "$pre_dev"
		run git checkout "$feature"
		die "Squash merge conflicts with $DEV_BRANCH. Resolve on '$feature', then retry."
	fi
	if git diff --cached --quiet; then
		run git checkout "$feature"
		info "'$feature' has nothing new vs $DEV_BRANCH — nothing to ship."
		exit 0
	fi
	run git commit -m "$msg"

	if ! gate; then
		err "Gate failed."
		run git reset --hard "$pre_dev"
		run git checkout "$feature"
		die "$DEV_BRANCH rolled back to ${pre_dev:0:9}. Nothing shipped."
	fi
	ok "Gate passed on the merged state."

	if [ "$DEPLOY_LOCAL" -eq 1 ] && ! build_local; then
		err "Build failed."
		run git reset --hard "$pre_dev"
		run git checkout "$feature"
		die "$DEV_BRANCH rolled back to ${pre_dev:0:9}. Nothing shipped."
	fi

	if [ "$DRY_RUN" -eq 1 ]; then
		run git reset --hard "$pre_dev"
		run git checkout "$feature"
		ok "[dry-run] Rolled back; nothing pushed. Re-run without --dry-run to ship."
		exit 0
	fi

	promote_main
	push_refs
	cleanup_branch "$feature"
	run git checkout "$DEV_BRANCH"
	ok "Shipped '$feature' → $MAIN_BRANCH."
	after_push
}

promote_only() {
	info "Promote: $DEV_BRANCH → $MAIN_BRANCH (you're on $DEV_BRANCH)"
	run git pull --ff-only "$REMOTE" "$DEV_BRANCH"

	if ! gate; then
		die "Gate failed on $DEV_BRANCH. Nothing promoted."
	fi
	ok "Gate passed on $DEV_BRANCH."

	if [ "$DEPLOY_LOCAL" -eq 1 ] && ! build_local; then
		die "Build failed on $DEV_BRANCH. Nothing promoted."
	fi

	if [ "$DRY_RUN" -eq 1 ]; then
		ok "[dry-run] $DEV_BRANCH is green; nothing pushed. Re-run without --dry-run to promote."
		exit 0
	fi

	promote_main
	push_refs
	run git checkout "$DEV_BRANCH"
	ok "Promoted $DEV_BRANCH → $MAIN_BRANCH."
	after_push
}

# PROMOTION=conversation: the gate on the branch as it is, then the branch goes to the
# authority (GitHub) for ApeDevil to inspect and for Claude to ship. Nothing here touches main.
branch_only() {
	local feature="$1" url
	url="$(git remote get-url "$REMOTE")"
	case "$url" in
		*github.com[:/]*) ;;
		*) die "$REMOTE is $url — feature branches go to GitHub, the authoritative repo. Fix with: git remote set-url $REMOTE https://github.com/ApeDevil/v10r.git" ;;
	esac
	[ "$DEPLOY_LOCAL" -eq 0 ] || die "--deploy does not apply: this repo deploys when Claude ships main."
	if [ "$(git rev-list --count "$REMOTE/$MAIN_BRANCH..HEAD")" = 0 ]; then
		info "'$feature' has nothing beyond $REMOTE/$MAIN_BRANCH — nothing to push."
		exit 0
	fi
	# The squash lands on the current main, so the gate must see a tree that contains it —
	# a branch on an older base would pass here and merge untested.
	git merge-base --is-ancestor "$REMOTE/$MAIN_BRANCH" HEAD \
		|| die "'$feature' does not contain current $REMOTE/$MAIN_BRANCH, so the gate would test a tree that will not ship. Bring it in first: git merge $REMOTE/$MAIN_BRANCH"

	info "Gate '$feature' at $(git rev-parse --short HEAD) (PROMOTION=conversation: main is Claude's to ship)"
	gate || die "Gate failed. Nothing pushed."
	ok "Gate passed."

	if [ "$DRY_RUN" -eq 1 ]; then
		ok "[dry-run] Nothing pushed."
		exit 0
	fi
	run git push -u "$REMOTE" "$feature"
	ok "Pushed '$feature' at $(git rev-parse HEAD)."
	info "Once you and Claude agree '$feature' works, Claude squashes it into $MAIN_BRANCH; then deploy with: vr dp"
}

# ---- preconditions ----
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Not inside a git repository."

if ! git diff --quiet || ! git diff --cached --quiet; then
	err "Working tree has uncommitted changes to tracked files:"
	git status --short >&2
	die "Commit or stash them first."
fi

untracked="$(git ls-files --others --exclude-standard)"
if [ -n "$untracked" ]; then
	warn "Untracked files present (these will NOT be shipped):"
	printf '%s\n' "$untracked" | sed 's/^/    /'
fi

current="$(git symbolic-ref --short HEAD 2>/dev/null)" || die "Detached HEAD — checkout a branch first."

info "Fetching $REMOTE…"
run git fetch --quiet "$REMOTE"

if [ "$PROMOTION" = "conversation" ]; then
	case "$current" in
		"$MAIN_BRANCH"|"$DEV_BRANCH") die "You're on $current. In this repo work happens on a feature branch, and main moves only when Claude ships it." ;;
		*) branch_only "$current"; exit 0 ;;
	esac
fi

case "$current" in
	"$MAIN_BRANCH") die "You're on $MAIN_BRANCH. Switch to a feature branch or $DEV_BRANCH to ship." ;;
	"$DEV_BRANCH")  promote_only ;;
	*)              full_train "$current" ;;
esac
