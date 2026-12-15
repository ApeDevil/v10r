#!/usr/bin/env bash
set -euo pipefail

ROOT=/wasm/modules
EMSDK_VERSION=3.1.47
ESPEAK_NG_REPOSITORY=https://github.com/ApeDevil/espeak-ng.git
PIPER_PHONEMIZE_REPOSITORY=https://github.com/ApeDevil/piper-phonemize.git
ESPEAK_NG_DATA_TAG=v10r-piper-wasm-1.0.0-data
ESPEAK_NG_DATA_COMMIT=8593723f10cfd9befd50de447f14bf0a9d2a14a4
ESPEAK_NG_LIBRARY_TAG=v10r-piper-wasm-1.0.0-library
ESPEAK_NG_LIBRARY_COMMIT=0f65aa301e0d6bae5e172cc74197d32a6182200f
PIPER_PHONEMIZE_TAG=v10r-piper-wasm-1.0.0
PIPER_PHONEMIZE_COMMIT=cfff8e52ebaea37c7e953ae2d06b174acb827ac4
EXPECTED_WASM=b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6
EXPECTED_JS=fef0c2fc442d24fdef5c7c7cc37d5da2314407640fe11ab1bfe347c723dff19b

mkdir -p "$ROOT"
cd "$ROOT"

[ -d emsdk ] || git clone https://github.com/emscripten-core/emsdk.git emsdk
./emsdk/emsdk install "$EMSDK_VERSION"
./emsdk/emsdk activate "$EMSDK_VERSION"
source ./emsdk/emsdk_env.sh
TOOLCHAIN_FILE="$EMSDK/upstream/emscripten/cmake/Modules/Platform/Emscripten.cmake"
sed -i -E 's/int\s+(iswalnum|iswalpha|iswblank|iswcntrl|iswgraph|iswlower|iswprint|iswpunct|iswspace|iswupper|iswxdigit)\(wint_t\)/\/\/\0/g' \
	"$EMSDK/upstream/emscripten/cache/sysroot/include/wchar.h"

pinned() {
	[ "$(git -C "$1" rev-parse "$2^{commit}")" = "$3" ] || { echo "tag $2 is not $3" >&2; exit 1; }
}

[ -d espeak-ng ] || git clone "$ESPEAK_NG_REPOSITORY" espeak-ng
git -C espeak-ng fetch --tags "$ESPEAK_NG_REPOSITORY"
pinned espeak-ng "$ESPEAK_NG_DATA_TAG" "$ESPEAK_NG_DATA_COMMIT"
pinned espeak-ng "$ESPEAK_NG_LIBRARY_TAG" "$ESPEAK_NG_LIBRARY_COMMIT"
git -C espeak-ng checkout "$ESPEAK_NG_DATA_COMMIT"
(cd espeak-ng && ./autogen.sh && ./configure && make)
git -C espeak-ng archive --format=zip --prefix="espeak-ng-$ESPEAK_NG_LIBRARY_COMMIT/" \
	-o "$ROOT/espeak-ng-library.zip" "$ESPEAK_NG_LIBRARY_COMMIT"

[ -d piper-phonemize ] || git clone "$PIPER_PHONEMIZE_REPOSITORY" piper-phonemize
git -C piper-phonemize fetch --tags "$PIPER_PHONEMIZE_REPOSITORY"
pinned piper-phonemize "$PIPER_PHONEMIZE_TAG" "$PIPER_PHONEMIZE_COMMIT"
git -C piper-phonemize checkout -- .
git -C piper-phonemize checkout "$PIPER_PHONEMIZE_COMMIT"
cd piper-phonemize
sed -i "s#https://github.com/rhasspy/espeak-ng/archive/$ESPEAK_NG_LIBRARY_COMMIT.zip#file://$ROOT/espeak-ng-library.zip#" CMakeLists.txt
rm -rf build
emmake cmake -Bbuild -DCMAKE_INSTALL_PREFIX=install -DCMAKE_TOOLCHAIN_FILE="$TOOLCHAIN_FILE" -DBUILD_TESTING=OFF -G "Unix Makefiles" \
	-DCMAKE_CXX_FLAGS="-O3 -s INVOKE_RUN=0 -s MODULARIZE=1 -s EXPORT_NAME='createPiperPhonemize' -s EXPORTED_FUNCTIONS='[_main]' -s EXPORTED_RUNTIME_METHODS='[callMain, FS]' --preload-file $ROOT/espeak-ng/espeak-ng-data@/espeak-ng-data"
emmake cmake --build build --config Release || true
sed -i 's+$(MAKE) $(MAKESILENT) -f CMakeFiles/data.dir/build.make CMakeFiles/data.dir/build+#\0+g' \
	build/e/src/espeak_ng_external-build/CMakeFiles/Makefile2
sed -i 's/using namespace std/\/\/\0/g' build/e/src/espeak_ng_external/src/speechPlayer/src/speechWaveGenerator.cpp
emmake cmake --build build --config Release

echo "$EXPECTED_WASM  build/piper_phonemize.wasm" | sha256sum --check
echo "$EXPECTED_JS  build/piper_phonemize.js" | sha256sum --check
echo "piper_phonemize.data: compare the German subset with espeak-language-subset.test.ts"
