#!/usr/bin/env bash
# Check crates/signed-update and write down which files passed.
#
#   bash scripts/signed-update/check.sh
#
# What the written file proves: docs/blueprint/communication/signed-updates.md, "Check a change to the crate".
set -euo pipefail

cd "$(dirname "$0")/../.."

CRATE=crates/signed-update
CHECKS='cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
cargo build --locked --release --lib --no-default-features --target thumbv7em-none-eabihf'

mapfile -t inputs < <(find "$CRATE" -path "$CRATE/target" -prune -o -type f ! -name check-manifest.json -print | LC_ALL=C sort)
inputs+=(scripts/signed-update/check.sh)
before=$(sha256sum "${inputs[@]}")

(cd "$CRATE" && bash -euo pipefail -c "$CHECKS")

if [ "$(sha256sum "${inputs[@]}")" != "$before" ]; then
	echo "signed-update: the sources changed during the checks, run them again" >&2
	exit 1
fi

{
	printf '{\n\t"checkedWith": "%s",\n\t"inputs": {' "$(cd "$CRATE" && rustc --version)"
	separator=''
	while read -r hash file; do
		printf '%s\n\t\t"%s": "%s"' "$separator" "$file" "$hash"
		separator=','
	done <<< "$before"
	printf '\n\t}\n}\n'
} > "$CRATE/check-manifest.json"
