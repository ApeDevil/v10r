#!/usr/bin/env bash
# Runs the crawler study collector inside the v10r container from maki's cron:
#   maki-collect.sh probe | requests | firewall
# The token is read from $CRAWLER_STUDY_TOKEN_FILE (default ~/.config/v10r/vercel-token, mode 600)
# when the shell has no VERCEL_TOKEN, and reaches the container by name only, never on a command line.
set -euo pipefail
repo="$(cd "$(dirname "$(readlink -f "$0")")/../.." && pwd)"
eval "$(grep -E '^VERCEL_(ORG|PROJECT)_ID=[A-Za-z0-9_]+$' "$repo/.vrrc")"
if [ -z "${VERCEL_TOKEN:-}" ]; then
	VERCEL_TOKEN="$(cat "${CRAWLER_STUDY_TOKEN_FILE:-$HOME/.config/v10r/vercel-token}")"
fi
export VERCEL_TOKEN VERCEL_ORG_ID VERCEL_PROJECT_ID
exec podman exec -e VERCEL_TOKEN -e VERCEL_ORG_ID -e VERCEL_PROJECT_ID -w /app "${V10R_CONTAINER:-v10r}" \
	bun run crawler:collect "$@"
