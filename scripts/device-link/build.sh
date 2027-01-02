#!/usr/bin/env bash
# Check crates/device-link and compile it to the committed src/lib/device-link/wasm/.
#
#   bash scripts/device-link/build.sh
#
# Why the output is committed, what the manifest proves and when to rebuild:
# docs/blueprint/communication/device-link.md § Build.
set -euo pipefail

cd "$(dirname "$0")/../.."

RUST_IMAGE="docker.io/library/rust:1.97-slim@sha256:8e8cf8f7fd54a2d23d5a743b3a03f56e26b6c774276c33fa0595111704ebb15c"
BINDGEN_VERSION="0.2.127"
CRATE=crates/device-link
OUT=src/lib/device-link/wasm
CHECKS='cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo clippy --locked --all-targets --features simulation -- -D warnings
cargo clippy --locked --target wasm32-unknown-unknown --features browser -- -D warnings
cargo test --locked --features simulation
cargo build --locked --release --target thumbv7em-none-eabihf'

sha() { sha256sum "$1" | cut -d' ' -f1; }
entries() {
	local separator=''
	for file in "$@"; do
		printf '%s\n\t\t"%s": "%s"' "$separator" "$file" "$(sha "$file")"
		separator=','
	done
}

mapfile -t inputs < <(find "$CRATE" -path "$CRATE/target" -prune -o -type f -print | LC_ALL=C sort)
inputs+=(scripts/device-link/build.sh)
before=$(entries "${inputs[@]}")

ENGINE="${CONTAINER_ENGINE:-$(command -v podman >/dev/null && echo podman || echo docker)}"
# shellcheck disable=SC2086
"$ENGINE" run --rm ${CONTAINER_ARGS:-} \
	-v "$PWD:/work" \
	-v v10r-cargo-registry:/usr/local/cargo/registry \
	-v v10r-rustup:/usr/local/rustup \
	-v v10r-wasm-tools:/tools \
	-v v10r-device-link-target:/target \
	-e CARGO_TARGET_DIR=/target \
	-w "/work/$CRATE" \
	"$RUST_IMAGE" bash -euo pipefail -c "
		$CHECKS
		cargo rustc --locked --lib --release --target wasm32-unknown-unknown --features browser --crate-type cdylib
		if [ \"\$(/tools/bin/wasm-bindgen --version 2>/dev/null || true)\" != 'wasm-bindgen $BINDGEN_VERSION' ]; then
			cargo install wasm-bindgen-cli --version '$BINDGEN_VERSION' --locked --root /tools --target-dir /tmp/wasm-bindgen-cli
		fi
		/tools/bin/wasm-bindgen --target web --out-dir /work/$OUT --out-name device_link \
			/target/wasm32-unknown-unknown/release/v10r_device_link.wasm
	"

if [ "$(entries "${inputs[@]}")" != "$before" ]; then
	echo "device-link: the sources changed during the build, run it again" >&2
	exit 1
fi

mapfile -t outputs < <(find "$OUT" -type f ! -name build-manifest.json | LC_ALL=C sort)
cat > "$OUT/build-manifest.json" <<EOF
{
	"image": "$RUST_IMAGE",
	"bindgenVersion": "$BINDGEN_VERSION",
	"inputs": {$before
	},
	"outputs": {$(entries "${outputs[@]}")
	}
}
EOF

ls -l "$OUT"
