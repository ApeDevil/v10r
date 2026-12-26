---
description: "Where the exact source of every compiled third-party file under a copyleft license stays available."
---

# Corresponding source for third-party binaries

When the site serves a compiled third-party file under a copyleft license (GPL, LGPL, MPL), the
exact source it was built from has to stay available for as long as the file is served. This is
the one way it is kept here: free, no forks, no archives, no scheduled monitoring, nothing added to
the repository or the deployment.

## Steps

1. **Pin the exact upstream commits** the file is built from, by full SHA, not by branch or tag. A
   commit SHA names one tree forever; GitHub serves it as zip and tar.gz at
   `https://github.com/<owner>/<repo>/tree/<sha>` for as long as the upstream repository publishes
   it.
2. **Write the recipe** as `scripts/build/<package>/rebuild.sh`: it fetches each pinned commit from
   upstream, refuses a commit the upstream no longer publishes, applies any source patch itself
   (the patches are the only modifications), and ends with a SHA-256 check of the outputs against
   the files the site serves.
3. **Rebuild once** from the pins and record the result (byte-identical or the named difference) in
   the feature's design doc.
4. **Write the notice** as `scripts/build/<package>/NOTICE.txt`: components and licenses, the output
   hashes, and per source the upstream commit URL. Register it with the license text in
   `CORRECTED_LICENSES` (`scripts/build/third-party-licenses.ts`), so `/third-party-licenses.txt`
   carries it whenever the package is in the build. The page that offers the file names that
   license file, beside the download.
5. **Check availability on demand, before distributing.** Where the file reaches a reader only on
   request (an opt-in capability), the page asks the upstream host whether each pinned commit is
   still published, after the reader agrees and before anything is downloaded. A confirmed removal
   (GitHub 404, 410 or 422) stops provisioning; a blocked, rate-limited or failing check stops it
   too, reported as *unverifiable*, never as removed. Either way nothing is kept, the reader may
   retry, and the rest of the site works.
6. **On a version change**, repeat 1 to 4.

**The known gap:** this depends on upstream keeping the commits. If a pinned commit disappears, the
on-demand check stops new distribution at once, but copies already in readers' browsers stay, and
the obligation to offer source for them is not met until the source is published again (by restoring
a copy somewhere or withdrawing the runtime). Keeping a copy in advance (a fork or an archive) would
close the gap; it was declined for its maintenance cost (owner decision, 2026-12-15).

## In use

| Package | Pinned upstream commits | Recipe and check |
|---|---|---|
| `@diffusionstudio/piper-wasm` 1.0.0 (Read aloud neural voice) | `wide-video/piper-phonemize` `cfff8e52`; `rhasspy/espeak-ng` `0f65aa30` (library), `8593723f` (data) | [`rebuild.sh`](../../../scripts/build/piper-phonemize/rebuild.sh), `RUNTIME_SOURCES` in `src/lib/showcases/read-aloud/source-availability.ts`; findings in [read-aloud-provisioned-voice.md](../../blueprint/design/read-aloud-provisioned-voice.md#provenance-and-corresponding-source-of-the-gpl-runtime) |
