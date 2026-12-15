# Corresponding source for third-party binaries

When the site serves a compiled third-party file under a copyleft license (GPL, LGPL, MPL), the
exact source it was built from has to stay available for as long as the file is served. This is
the one way it is kept here: free, no automation, nothing added to the repository or the
deployment.

## Steps

1. **Fork each upstream repository** under the `ApeDevil` GitHub account (public). A fork keeps the
   whole history and survives a deleted or rewritten upstream. Creating it is the owner's step.
2. **Tag the exact commit** in the fork: `v10r-<package>-<version>`, with a suffix when one package
   needs two commits of one repository (`-library`, `-data`). Never move a tag; a new version gets
   a new tag.
3. **Write the recipe** as `scripts/build/<package>/rebuild.sh`: it clones from the forks, checks
   that each tag resolves to the pinned commit, applies any source patch itself, and ends with a
   SHA-256 check of the outputs against the files the site serves.
4. **Rebuild once** from the forks and record the result (byte-identical or the named difference)
   in the feature's design doc.
5. **Write the notice** as `scripts/build/<package>/NOTICE.txt`: components and licenses, the
   output hashes, and per source the fork's tag URL and the commit. Register it with the license
   text in `CORRECTED_LICENSES` (`scripts/build/third-party-licenses.ts`), so
   `/third-party-licenses.txt` carries it whenever the package is in the build. The page that offers
   the file names that license file.
6. **On a version change**, repeat 2 to 5; old tags stay for files still cached by readers.

Source archives are not committed here and not deployed: GitHub serves each tag as zip and tar.gz
from the fork.

## In use

| Package | Forks and tags | Recipe |
|---|---|---|
| `@diffusionstudio/piper-wasm` 1.0.0 (Read aloud neural voice) | `ApeDevil/piper-phonemize` `v10r-piper-wasm-1.0.0`; `ApeDevil/espeak-ng` `v10r-piper-wasm-1.0.0-library`, `v10r-piper-wasm-1.0.0-data` | [`rebuild.sh`](../../../scripts/build/piper-phonemize/rebuild.sh), findings in [read-aloud-provisioned-voice.md](../../blueprint/design/read-aloud-provisioned-voice.md#provenance-and-corresponding-source-of-the-gpl-runtime) |
