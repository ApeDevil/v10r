#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
for variant in scalar simd; do
	[ "$variant" = simd ] && features=+simd128 || features=-simd128
	rustc --edition 2021 --crate-type cdylib --target wasm32-unknown-unknown \
		-C opt-level=3 -C lto -C codegen-units=1 -C panic=abort -C strip=symbols -C "target-feature=$features" \
		-o "kernels.$variant.wasm" kernels.rs
done
sha256sum kernels.rs kernels.scalar.wasm kernels.simd.wasm > kernels.sha256
rustc --version
