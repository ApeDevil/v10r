#!/usr/bin/env bash
#
# codespace-create.sh — prepare a GitHub Codespace for `vr dc` (.devcontainer's
# postCreateCommand). Does what the v10r container's startup does on maki: the pinned Bun, a
# frozen-lockfile install, and an .env — the placeholder one, because the production build
# checks its format only and bakes no value in (docs/stack/ops/shipping.md → Deploy).
# Idempotent; it never touches a remote or a deploy.
#
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/../.."

want="$(sed -n 's/.*"packageManager": *"bun@\([^"]*\)".*/\1/p' package.json)"
have="$(bun --version 2>/dev/null || true)"
if [ "$have" != "$want" ]; then
	echo "codespace-create: bun ${have:-missing} → installing bun@$want from npm"
	npm install --global --silent "bun@$want"
	hash -r
fi

bun install --frozen-lockfile

if [ ! -f .env ]; then
	cp .env.placeholder .env
	echo "codespace-create: wrote .env from .env.placeholder (format-only values)"
fi

if sudo -n true 2>/dev/null; then
	sudo ln -sf "$PWD/bin/vr" /usr/local/bin/vr
else
	bash bin/vr install
fi

echo "codespace-create: ready — release main with: vr dc"
