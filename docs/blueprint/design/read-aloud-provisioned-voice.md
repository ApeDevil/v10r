# Read aloud: a provisioned voice (ACN-1 prototype)

A **provisioned voice** is a neural voice that the reader's browser downloads straight from its
public source, after the reader agreed on an offer that states the source, license, size and what
leaves the device; the browser verifies it against a SHA-256 fixed in this site's code, keeps it in
site storage and runs it on the device. It is the second way of [Read aloud](./read-aloud.md), after
the device's own voices, and this page records the prototype that proves it can work: the showcase
`/showcases/read-aloud` (#227, program #226). Site-wide adoption is #228; the pattern record, its
evidence and the final documentation are #229.

The prototype is isolated: its code is `src/lib/showcases/read-aloud/`, its page the showcase
route, and no narrated page loads any of it. The device voice still comes first; the showcase reads
its sample with the one shared narration (`ReadAloud`, `attachReadAloud`) and opens the shared Voice
Assistance dialog for the native setup alternative.

## Decision: engine and voice

Checked on 2026-12-14 against the sources named; sizes measured from the npm packages.

| Candidate | What it is | Why |
|---|---|---|
| **Piper voice + ONNX Runtime Web (chosen)** | Piper (VITS) voice as ONNX, run by `onnxruntime-web` 1.31.1 (MIT, Microsoft) on its CPU WebAssembly backend, single-threaded; phonemes from Piper's own phonemizer (`@diffusionstudio/piper-wasm` 1.0.0: `piper_phonemize` compiled with eSpeak NG) | The only reviewed runtime that runs Piper's published voices unchanged; one executable (14.8 MB wasm) plus a 0.64 MB phonemizer; the phonemizer is the one Piper trained with, so its phonemes match the voice |
| sherpa-onnx (Apache-2.0) | ONNX Runtime and eSpeak NG compiled into one wasm package (16.8 MB unpacked on npm) | Same work in a larger, less granular package; the language data cannot be cut to one language without rebuilding it |
| `phonemizer` (npm, xenova, Apache-2.0 as declared) | eSpeak NG compiled to JavaScript | Ships English only (`Invalid language identifier: "de"`); the Thorsten voice needs German |
| `piper-tts-web` (MIT) | Wrapper around the same two runtimes, plus transformers.js | Brings transformers.js and a voice catalogue this prototype does not need; reading its source showed the call sequence used here |
| Kokoro (kokoro-js) | 82 M-parameter model, about 80 MB and more | No German voice; larger |
| MMS-TTS (`facebook/mms-tts-deu`) | Meta's massively multilingual voices | CC-BY-NC 4.0: not usable on a site whose use is not clearly non-commercial |

**Voice:** `de_DE-thorsten_cc0-medium` from
[Thorsten-Voice/Piper-Thorsten-CC0](https://huggingface.co/Thorsten-Voice/Piper-Thorsten-CC0), pinned
to revision `ea07559a7ffa08b446227ddd59f71bc22d919493`: German, one male speaker, medium quality,
22,050 Hz, `phoneme_type: espeak`. Its Hub page shows 63.5 MB and SHA-256
`3fb6d89734bba7b995e398955722a1aae8ccd237bf64ed67f5256f79300fb62f`; the configuration (5.03 kB)
has no hash on the Hub. The model card states it was trained only on the author's own
Thorsten-Voice recordings (dataset `Thorsten-Voice/TV-44kHz-Full`, CC0, about 9.7 h), from
Piper-Scratch through Piper-Base, with no third-party checkpoint, and that it replaces the older
`de_DE-thorsten-medium`, fine-tuned from the `lessac` voice whose commercial-use license is unclear.
That is why the older voices in `rhasspy/piper-voices` (repository license MIT, datasets of mixed
terms) were not chosen.

## Flow

1. The page loads with no engine, model or third-party request. Opening the offer reads only
   whether this site's voice cache exists (`caches.has`), locally.
2. The offer states voice, source and fixed revision, licenses, lineage, sizes, what leaves the
   device, where it is kept, the work on the device, the integrity check and the limits. *Download
   and verify* and *Not now* are equal buttons; nothing is preselected.
3. On agreement the browser first asks `api.github.com` whether each pinned upstream commit of the
   GPL runtime's source is still published (`source-availability.ts`: three GETs, anonymous, no
   referrer, reply capped at 64 KB, the answered SHA must equal the pin), then has the worker confirm
   with bodiless `HEAD` requests that this site still serves the three runtime files (skipped for a
   file already kept), so no runtime bytes move before the voice is verified. A commit GitHub reports missing (404, 410, 422) or a runtime
   file this site no longer serves (404, 410) stops provisioning as *removed*; a blocked,
   rate-limited, failing or unexpected answer stops it as *unverifiable*, which the page words as not
   a removal. Nothing is kept; the button offers the same agreement again as the retry.
   Then the browser fetches the configuration, then the model, from `huggingface.co`
   (`credentials: omit`, `referrerPolicy: no-referrer`, `cache: no-store`, CORS). A response whose
   final address is not one of `PROVISIONED_VOICE_HOSTS` is refused; so is an announced or streamed
   body over its cap (model 64,000,000 B, configuration 16,384 B), a status other than 2xx (429 is
   named), a configuration of another shape (`readVoiceConfig`), and a model whose SHA-256 differs
   from the pin. Cancel aborts the fetch. There is no retry.
4. Only then are both kept, each with its digest, in the Cache Storage cache
   `v10r-provisioned-voice-v1`. A storage refusal clears what was written.
5. A worker loads the reviewed runtime from this site (ONNX Runtime wasm, the phonemizer and the
   German eSpeak NG data, about 16 MB decoded) and the model. Each runtime file is read from the
   same voice cache first and fetched from this site only when it is not there (`runtime-store.ts`):
   the fetch asks for `cache: 'no-store'`, which the service worker leaves to the network
   (`shouldHandle` in `#lib/pwa/sw-policy.ts`), so no second copy lands in the build cache; the
   body is read under its cap (`RUNTIME_FILE_MAX` for the two wasm files, the exact size the build
   emitted for the language data) and kept beside the voice. The worker hands the
   bytes to ONNX Runtime (`wasmBinary`) and the phonemizer (`wasmBinary`, `getPreloadedPackage`)
   instead of letting them fetch. The fixed sample is split into sentences, phonemized, framed as
   Piper does (`^ _ … $`) with the voice's own phoneme map, inferred, and played through Web Audio.
   The audio is neither kept nor sent.
6. On a later visit, opening the offer re-reads the kept files and re-verifies them before use; a
   mismatch deletes the cache and says so. Starting the voice then transfers nothing: the model and
   every runtime file come from the cache, and the page reports each runtime file as *from this
   browser's storage*. *Delete the voice from this browser* deletes all of it.

**Download once, reuse locally.** The runtime files have content-hashed names, so a deployment that
does not change them keeps their addresses, and the kept copies keep serving. A deployment that
changes one (a new runtime version) gives it a new address: the next start fetches that file once
and drops the entries no current address names (`keepOnly`), so old versions do not pile up. A
failed or capped fetch keeps nothing and is not retried; a storage refusal on writing a runtime file
still lets that one start run, and the next start fetches it again. Before any transfer the offer
checks `navigator.storage.estimate()` against the worst case (model and configuration caps plus
the runtime caps) and refuses with the storage message when it does not fit.

The kept voice and runtime are not permanent. The browser may evict them under storage pressure
(the page asks for no persistent storage), the reader can clear site data, and signing out of this
site clears them with `Clear-Site-Data: "storage"`; any of these simply leads back to the offer.
A site update does not: the service worker drops only its own caches of earlier builds
(`isStaleWorkerCache`); before this prototype it dropped every cache on the origin at each
activation. There is no cloud fallback: without the kept voice, the device's own voices read.

The download is switched off in every default build, production included: `PROVISIONING_RELEASED`
is a build-time constant (`provisioning-release.ts`, set in `vite.config.ts`), true in development
and tests and in a production build only when `V10R_PROVISIONING=local-acceptance`
(`bun run build:local-acceptance`). With it false, the offer stays readable but its download is
disabled with a notice, the privacy policy carries no paragraph about the voice, `connect-src` names
no extra host, and the bundler drops the worker client (`worker-synthesis.ts`, reached only through
`releasedSynthesis()` in `synthesis.ts`), so the build emits no runtime file and no ONNX Runtime
notice. Where it is true, only this showcase loads it, after the reader agreed or with a kept voice
(the snapshot refuses a route whose module closure reaches a runtime file). Releasing it publicly is
a change of that constant's production value, the owner's decision (*Before the first production
deploy*).

### The language subset

The phonemizer package ships eSpeak NG data for every language (18 MB). `espeakLanguageSubset('de')`
(`scripts/build/espeak-language-subset.ts`, a Vite plugin in the client and worker builds) keeps the
phoneme tables (`phondata`, `phonindex`, `phontab`, `intonations`), `de_dict` and `lang/gmw/de`
(715,652 B), emits them as an asset and rewrites the loader's file list. The dev server pre-bundles
the loader before a transform can see it, so it serves the full package. `espeak-language-subset.test.ts`
holds the subset byte for byte against the original.

### Content Security Policy

In a build with the download switched on, `connect-src` gains `https://api.github.com` (the source check) and `https://huggingface.co` and the Hub's file hosts `cas-bridge.xethub.hf.co`,
`cdn-lfs.hf.co` and `cdn-lfs-us-1.hf.co` (`PROVISIONED_VOICE_HOSTS`). A resolve URL answers with a
redirect to one of those; which one serves this repository was not observable here (the Hub is
outside this environment's network), so all four stay until the first real download shows which
ones are used; the first real download names the host, and the list narrows to it. SvelteKit writes
one policy for every page (a `<meta>` in each prerendered file), so the hosts appear on every page,
about 40 B gzip each; a page cannot widen the policy for itself alone. The relaxation is for fetches
only; it adds no script source (`'wasm-unsafe-eval'` and `worker-src 'self' blob:` were already set).
A default build carries none of these hosts.

**Narrowing to the speech worker (assessed 2026-12-15, not implemented).** A dedicated worker loaded
from a same-origin URL is governed by the policy delivered with its own script response, not by the
page's. Checked in Chromium 158 with a page whose `connect-src` is `'self'`: the page's fetch to
another origin was blocked, the same fetch from a worker served without a policy header was allowed,
and from a worker served with `connect-src` naming a third origin it was blocked. Firefox and
Safari were not checked here. Two ways follow:

| | What changes | Pages' policy | Worker's policy |
|---|---|---|---|
| Move the source check and the Hub download into `synthesis.worker.ts` | the worker fetches and verifies, then keeps the files; the page only asks | as on `main`, no extra host | none: static files get no policy header, so the worker's fetches are bounded by its code (fixed URLs, redirect allow-list, pins), not by a policy |
| The same, plus a `Content-Security-Policy` header for `/_app/immutable/workers/synthesis.worker-*.js` | `vercel.json` `headers` (a protected path) | as on `main` | `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://api.github.com https://huggingface.co https://<file host>` |

The minimum host list is three: `api.github.com` (source check), `huggingface.co` (both resolve
URLs, and it serves the 5 kB configuration itself) and the one file host its redirect for the model
names. `cas-bridge.xethub.hf.co` is the expected one for a Xet-backed repository, but the Hub is not
reachable from the environment this was written in; the local acceptance run records it, and
`cdn-lfs.hf.co` and `cdn-lfs-us-1.hf.co` drop out unless that run shows one of them. Either way needs
the move into the worker and its tests rewritten; the second also needs a protected change. Both
are the owner's choice.

## Rights, privacy and AI Act findings

Dated 2026-12-14; read from the primary sources linked. This separates what is established from
what was implemented and from what remains a legal interpretation for the owner (or counsel). None
of it is legal advice or clearance.

### Provenance and corresponding source of the GPL runtime

`@diffusionstudio/piper-wasm` 1.0.0 (npm; repository `diffusion-studio/piper-wasm`, two commits of
2024-07-05) ships three files with a README that names the recipe of `wide-video/piper-wasm`
"as of JUN 2024", at unpinned `--depth 1` heads. The heads of that date were recovered and the
recipe was run again in this environment (2026-12-14), pinned:

| Input | Pin |
|---|---|
| Emscripten SDK | 3.1.47 |
| `wide-video/piper-phonemize` (MIT) | `cfff8e52ebaea37c7e953ae2d06b174acb827ac4` (2024-04-02, the head then and now) |
| `rhasspy/espeak-ng` library, fetched by piper-phonemize's CMake | `0f65aa301e0d6bae5e172cc74197d32a6182200f` |
| `rhasspy/espeak-ng` data, compiled on the host | `8593723f10cfd9befd50de447f14bf0a9d2a14a4` (2023-11-27, the head then and now) |
| Source patches | two, applied by the recipe: comment out the `isw*` declarations in Emscripten's `wchar.h`, and `using namespace std` in NV Speech Player's `speechWaveGenerator.cpp`; one build step (`data`) is skipped |

Result: `piper_phonemize.wasm` (SHA-256 `b777cd10…d7a9d6`) and `piper_phonemize.js`
(`fef0c2fc…dff19b`) are **byte-identical** to the package; `piper_phonemize.data` differs in one file
of 494, `th_dict` (Thai), which the German subset does not contain, so the served
`espeak-ng-data-de` bytes are reproduced too. The first build differed only by the build directory
embedded in two assertion paths, which is why the recipe builds under `/wasm/modules`. The recipe
is `scripts/build/piper-phonemize/rebuild.sh`; it checks both hashes.

Licenses as a whole: eSpeak NG is GPL-3.0-or-later (with ucd-tools, GPL-3.0-or-later, Unicode data
under the Unicode license, and NV Speech Player, GPL-3.0-or-later); piper-phonemize MIT with
nlohmann/json and uni-algo (MIT); the Emscripten runtime MIT/NCSA. The compiled phonemizer and its
data are therefore GPL-3.0-or-later; the package's "MIT" covers only its packaging. The build's
`/third-party-licenses.txt` now states that, with `scripts/build/piper-phonemize/NOTICE.txt` (components,
pins, hashes, the recipe) and the GPL-3.0 text, whenever the package is in the build.

**Where the source lives (decided 2026-12-15, review on PR 248):** at the exact upstream commits,
`wide-video/piper-phonemize` and `rhasspy/espeak-ng`, with no fork and no archive. `rebuild.sh`
fetches each pinned commit from upstream and refuses one that is not published. GPL-3.0 §6(d)
allows the source on another server with clear directions next to the object code, provided the
distributor ensures it stays available for as long as the object code is offered; because a third
party's server cannot be ensured in advance, the showcase checks the three commits after the
reader agrees and before anything is downloaded, and distributes nothing when one is gone or cannot
be verified. The fetch of all three pins from upstream was repeated on 2026-12-15 and succeeded;
the rebuild from them was byte-identical on 2026-12-14.
The general way and its known gap: [third-party-source.md](../../stack/ops/third-party-source.md).

### Licensing obligations, checked 2026-12-15

| Component, as served | License | Obligation | How it is met |
|---|---|---|---|
| Phonemizer wasm and loader, German eSpeak NG data | GPL-3.0-or-later as a whole (eSpeak NG, ucd-tools, NV Speech Player) | the license text, notices, and the complete corresponding source including scripts and patches (§4–6) | `/third-party-licenses.txt` (NOTICE with upstream commit links, GPL-3.0 text), named in the offer beside the download; `rebuild.sh` (patches, steps, hash check); availability checked before each provisioning |
| Unicode Character Database tables inside ucd-tools | Unicode license | its copyright and permission notice with the data | `COPYING.UCD` in the same entry |
| piper-phonemize, nlohmann/json, uni-algo inside the wasm | MIT | the copyright and permission notice | named in the NOTICE; their license files are in the upstream source at the pinned commit |
| Emscripten runtime in the loader | MIT / University of Illinois NCSA | notice | named in the NOTICE |
| ONNX Runtime Web 1.31.1 wasm and JavaScript | MIT; Microsoft's `ThirdPartyNotices.txt` for ONNX Runtime lists the third-party code its builds draw on (permissive licenses, and Eigen under MPL-2.0) | copyright and permission notices; for MPL-2.0 code in executable form, telling recipients where its source is | `scripts/build/onnxruntime-web/` (NOTICE with the source and the Eigen commit ORT pins, `LICENSE`, `ThirdPartyNotices.txt`, both of tag `v1.31.1`) in the same file; the package ships no license file, so the entry used to say only "MIT" |
| Thorsten CC0 voice model | CC0-1.0 | none; it is not served by this site | the offer names the license and source |
| v10r's synthesis worker (`synthesis.worker.ts`), bundled with the phonemizer loader and ORT in one worker | MIT (repository `LICENSE`) | as part of a combination with GPL code, offered under GPL-3.0-or-later with its source | MIT is GPL-compatible; the source is public in this repository; the NOTICE says so |

The build refuses a version of `onnxruntime-web` or `@diffusionstudio/piper-wasm` other than the
one its notices were checked for (`CORRECTED_LICENSES` in `scripts/build/third-party-licenses.ts`).

**For Velociraptor as a whole:** the combination is the synthesis worker (loader, wasm, ORT and
v10r's worker module, loaded together in one worker after the reader agrees). Pages talk to it
only through messages, and no other route loads any of its files (the snapshot enforces that).
Velociraptor stays MIT; the worker code, distributed together with the phonemizer, is also
available under GPL-3.0-or-later, which MIT allows. A project that adopts this pattern takes the
same obligations whenever it serves the phonemizer.

**Not established:** whether the GPL "combined work" line runs at the worker or also reaches the
page that posts messages to it; read either way, the site's code is MIT, public and GPL-compatible,
so the obligations are met the same way. The emsdk version is named and public, and its one header
patch is in the recipe; a generally available build tool used otherwise unmodified is not part of
the corresponding source (GPL-3.0 §1).

### Voice and model rights

- **Model card** ([Thorsten-Voice/Piper-Thorsten-CC0](https://huggingface.co/Thorsten-Voice/Piper-Thorsten-CC0)):
  "License: cc0-1.0"; "Model, checkpoints, configuration and samples are dedicated to the public
  domain"; trained "exclusively on my own Thorsten-Voice CC0 recordings" (Thorsten-Voice
  2022.10-Neutral, dataset `Thorsten-Voice/TV-44kHz-Full`); "There is no lessac checkpoint or any
  other third-party model anywhere in its training history." These are the rights holder's own
  statements; the intermediate Piper-Scratch and Piper-Base repositories were not inspected.
- **Hugging Face terms** ([terms of service](https://huggingface.co/terms-of-service), effective
  2022-09-15): a license notice accompanying content stays in force and is "not intended to be
  replaced or overridden"; downloaded content is "at your own risk". No clause restricts a third
  party's page from letting a browser fetch public files; the Content Policy and Supplemental Terms
  were not read.
- **Rate limits** ([Hub rate limits](https://huggingface.co/docs/hub/rate-limits)): anonymous resolver
  requests 3,000 per 5 minutes per IP, "subject to change"; each reader's browser downloads once,
  from its own address.

### Privacy (GDPR) and storage (TDDDG)

- **What reaches whom (established):** the reader's browser sends GitHub (the source check, three
  small API requests) and Hugging Face its IP address and ordinary request data; GitHub, Inc.
  processes them under the [GitHub General Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)
  (not re-read from this environment); the reasoning below on transfer and role applies to it the
  same way; this site receives neither those data nor the model, and nothing about
  the text or the audio leaves the device. Hugging Face's [privacy policy](https://huggingface.co/privacy)
  (effective 2023-03-28) is issued by Hugging Face, Inc., names Hugging Face SAS (Paris) as EU
  establishment under the CNIL, collects "your IP address" and session data, and names no transfer
  mechanism beyond "appropriate safeguards"; whether Hugging Face, Inc. is certified under the
  EU-U.S. Data Privacy Framework could not be read (the list needs a browser).
- **Transfer to a third country (assessment):** under the EDPB's
  [Guidelines 05/2021](https://edpb.europa.eu/system/files/2023-02/edpb_guidelines_05-2021_interplay_between_the_application_of_art3-chapter_v_of_the_gdpr_v2_en_0.pdf),
  a transfer needs an exporter that discloses data to an importer; data a person sends directly to
  a recipient abroad is not a transfer by anyone else. This site never holds the request data, so
  it makes no Chapter V transfer; Hugging Face's own processing is its responsibility.
- **Role (open):** the site decides that, when and where the browser makes the request. Read like a
  link the reader follows on purpose, Hugging Face alone controls the request data. Read like an
  embedded plugin (CJEU C-40/17 *Fashion ID*), the site is a joint controller for collecting and
  transmitting them, which would ask for an Art. 26 arrangement Hugging Face does not offer. The
  difference from *Fashion ID*: nothing happens on page load, the reader asks for the download
  after a full disclosure, and the site gains nothing from the transmission. Recommended reading:
  the first; for the owner or counsel to confirm.
- **Basis (implemented):** the offer's *Download and verify* is taken as consent (Art. 6(1)(a)
  GDPR) to the download and to keeping the voice and runtime in this browser (§ 25(1) TDDDG). It is
  informed (source, recipient, data, country, storage, size, limits, before any request), specific,
  given by an equal choice (*Not now* beside it), and withdrawn by *Delete the voice*. Consent holds
  whichever role applies, and it covers the storage even if § 25(2) no. 2 (strictly necessary for a
  service the user explicitly requested) also does; the DSK's
  [Orientierungshilfe Digitale Dienste](https://datenschutzkonferenz-online.de/media/oh/OH_Digitale_Dienste.pdf)
  (version 1.2, November 2024) counts web storage as storage under § 25(1). The only access before
  consent is `caches.has` on opening the offer, which the reader asked for, to show a voice kept
  after an earlier consent: § 25(2) no. 2.
- **Disclosures (implemented):** the offer states recipient, data, country, storage and the basis
  (`fact_basis`); the privacy policy gains a paragraph in section 9 in three languages.

### AI Act, Article 50

- **Established** (Commission [FAQ on Art. 50](https://digital-strategy.ec.europa.eu/en/faqs/transparency-obligations-under-article-50-ai-act),
  updated 2026-07-24): Article 50 applies from 2026-08-02; for systems placed on the market before
  that day, the 50(2) marking applies from 2026-12-02 (Digital Omnibus), interoperable detection
  from 2027-02-02. 50(2) binds providers of systems generating synthetic audio; it "does not apply
  when the AI system performs an assistive function for standard editing", and the Act's text adds
  systems that "do not substantially alter the input data provided by the deployer or the semantics
  thereof". The free and open-source exclusion of Art. 2(12) does not reach Article 50. The Code of
  Practice asks for two machine-readable techniques for audio (for example signed metadata and an
  imperceptible watermark).
- **Assessment (open):** putting the showcase into service under this site's name likely makes the
  site the provider of that AI system, even with a third party's model. The system reads a fixed,
  human-written text aloud without changing its words or meaning; that fits "does not
  substantially alter the input data … or the semantics thereof" better than any other reading, but
  the FAQ does not name text-to-speech. The audio is played and discarded, never offered as a file.
  50(4) (deep fakes) does not apply: the voice is published by its speaker for synthesis and the
  page says it is synthetic.
- **Implemented:** the offer states that it is synthetic speech, not a recording, before any
  download. No watermark was added: no reviewed technique exists for this runtime, and adding one is a
  model-level change. Recommended: rely on the exception and keep the disclosure; the owner decides
  before release whether to add marking anyway.
- **Update 2026-12-15:** the 2026-12-02 grace date has passed, and it never covered this system:
  the showcase is put into service after 2026-08-02, so 50(2) binds it from its first day unless
  the exception holds. The Commission's
  [guidelines](https://digital-strategy.ec.europa.eu/en/library/guidelines-transparency-obligations-providers-and-deployers-ai-systems)
  (published 2026-07-20, last updated 2026-11-05) give the examples of standard editing; their PDF
  could not be read from this environment, so whether they name text-to-speech is unchecked. The
  exception stays an escalated reading, not a clearance.

## Resource contract

| Resource | Bound |
|---|---|
| Upstream transfer per provisioning | ≤ 64,000,000 B model + ≤ 16,384 B configuration, one attempt, cancellable |
| Runtime from this site | ONNX Runtime wasm 14,848,852 B, phonemizer wasm 635,212 B, German eSpeak NG data 715,652 B (decoded), the worker chunk; loaded only after agreement or for a kept voice |
| Text | the fixed sample only, at most 1,000 characters, sentence by sentence, at most 4,000 phoneme ids per sentence |
| Worker | one at a time, closed on leaving the page; load and synthesis each bounded to 60 s |
| Storage | one cache: the voice (two entries) and the three runtime files of the current build, deleted on request, on a failed check or on sign-out; entries of earlier runtime versions are pruned at the next start; nothing in the service worker's build cache |
| Threads | `numThreads = 1` (the site is not cross-origin isolated) |

### Measured in the production build

`NODE_ENV=production`, `scripts/perf/snapshot.ts --check`, 2026-12-15 at the revision named on
PR #248, after merging `main` 1f090c0. The default build is the one `validate:build` and `vr dp` produce; the local acceptance
build is what a public release would measure.

| Ratchet | `main` ceiling | Default build | Local acceptance build | Cause |
|---|---|---|---|---|
| `opt_in_capability_kb` (new) | none | 0 | 15,951.7 | the four runtime files above, decoded; only where the download is on |
| `wasm_total_kb`, `model_total_kb` | 1,111 / 7,675 | 1,099.5 / 7,598.5 | same | unchanged: the runtime is counted under the opt-in ceiling |
| `total_client_js_kb` | 2,741 | 2,752.0 | about 2,755 | the showcase page and its voice demo with the source check, in three languages; the worker client and the privacy paragraphs only where the download is on |
| `baseline_js_kb` | 99.9 | 99.971 | about 100.0 | the new route's entry in the route table (main measures 99.863) |
| `doc_total_kb` | 38,038 | 38,273 | about 38,430 | this document, the showcase page and the third-party-source doc in three locales, and as Markdown; the hosts in every page's policy and the longer license file only where the download is on |
| `data_total_kb` | 12,323 | 12,415 | about 12,415 | the pages' data in three locales and two search entries per locale |
| `search_shard_kb`, `data_largest_kb` | 51.05 | 51.3 | 51.3 | the ru search shard gains those entries |
| `markdown_largest_kb` | 41 | 40.3 | 89.6 | `/third-party-licenses.txt` gains the phonemizer's NOTICE, the GPL-3.0 and Unicode texts and ONNX Runtime's notices only where the runtime ships |

The `main` column is `main` 1f090c0. `budgets.json` on the branch holds the default build:
`opt_in_capability_kb` 0, and `markdown_largest_kb`, `wasm_total_kb` and `model_total_kb` at `main`'s
values; raised, for the owner's approval, are `baseline_js_kb` 100, `total_client_js_kb` 2,753,
`doc_total_kb` 38,290, `data_total_kb` 12,425 and `search_shard_kb`/`data_largest_kb` 51.3. A
public release would further need `opt_in_capability_kb` about 15,952, `markdown_largest_kb` 89.6
and a few KB more on `total_client_js_kb` and `doc_total_kb` (the local acceptance figures are from
the build before that merge of `main`, plus the same difference). A local acceptance build is never
gated (`validate:build` would refuse it at `opt_in_capability_kb` 0), and `vr dp` rebuilds before it
uploads, so it cannot reach production.

## Protecting the hosted runtime

The runtime files are ordinary immutable static files on the CDN: no function runs, and a request
costs edge transfer like any other static file (the largest existing ones are a 3.7 MB 3D model
and 0.76 MB images). The new exposure is size: about 3.9 MB compressed for one complete set,
repeatable by anyone with the URLs, as any static file is.

What was weighed, against [cost safety](../../stack/ops/cost-safety.md):

| Measure | Bounds | Verdict |
|---|---|---|
| Per-IP or aggregate limit in the application | nothing: a static file never reaches the application | not possible without moving the files behind a function |
| Serving the files through a function with a limiter | adds an invocation and origin transfer per download, the failure class of the December incident; the Upstash limiter falls back to per-instance counting when Redis is out of quota (it is), so it gives no global count | rejected |
| Platform rate limiting | per IP at the edge | billed per request on this plan; cost safety rule 6 excludes it |
| Downloads for signed-in readers only | who may see the offer | does not protect a public static URL, and is not a cost bound; it also needs a function per download |
| **One firewall custom rule that denies the runtime paths (chosen as the cutoff)** | all new downloads at once, independent of any deployment | custom rules are free on every plan, and denied traffic incurs no CDN request or transfer charge ([usage and pricing](https://vercel.com/docs/vercel-firewall/vercel-waf/usage-and-pricing)) |
| A project budget on `v10r` that pauses production | the project's whole bill, every few minutes | free on Pro; counts all usage of the project ([Spend Management](https://vercel.com/docs/spend-management)) |
| Team spend limit and spend watchdog | the whole bill | existing ([cost safety §1](../../stack/ops/cost-safety.md#1-money)); the watchdog is report-only until armed |

So the files stay anonymous static files, guarded by what the client does and by an independent
switch:

- **Rate by design:** a browser fetches each file at most once per runtime version and keeps it;
  only after the reader agreed; no retry; a storage pre-check before any transfer.
- **Emergency cutoff for new downloads:** a firewall custom rule, *Deny*, on the request path
  matching
  `^/_app/immutable/(workers/)?assets/(ort-wasm-simd-threaded|piper_phonemize|espeak-ng-data-de)[.-]`.
  It stops every new runtime download within seconds and touches nothing else: pages, native Read
  aloud and readers who already keep the runtime go on working; a new start then fails with the
  plain unavailable message. It is a production setting, so it is written here and not applied;
  creating it (disabled, ready to switch on) is the owner's step.
- **Aggregate bound, and what it is not:** Vercel Pro has no hard cap. Spend Management checks
  "every few minutes", and pausing "can trigger several minutes after your spend reaches the budget
  amount"; a product budget (for example Fast Data Transfer) only notifies. The bound is therefore a
  budget plus the transfer of a few minutes after it is reached. The strongest one available at no
  cost is a **project budget on `v10r` with *pause production deployments* on**, set below the
  most the owner accepts to lose, with the spend watchdog armed as the second line; neither is set
  by this change, and the watchdog today stops nothing. Whether the team is on Vercel's Flat Rate
  CDN (a fixed CDN fee where spikes do not raise the bill) or on per-GB transfer (USD 0.15–0.35 per
  GB on demand) decides what a spike costs before the budget acts; that is the owner's to read in
  the dashboard. For scale: one complete set from this site is about 3.0 MB brotli, the same class
  as the 3.7 MB 3D model already served anonymously. Nothing here adds a quota system or a paid
  feature.

**Anonymous provisioning**, as the owner asked, once the project budget and the cutoff rule are in
place: signing in neither bounds cost nor protects a public static file, and would put a function
and an account in front of a feature that is meant to work without either.

## Transfer by origin and normal-page impact

One complete provisioning, first time, measured on the production build (`snapshot.ts`, table
*opt-in capability transfer*):

| Origin | File | Decoded | gzip | brotli |
|---|---|---|---|---|
| this site | ONNX Runtime wasm | 14,848,852 B | 3,878,250 B | 2,449,236 B |
| this site | German eSpeak NG data | 715,652 B | 367,204 B | 311,250 B |
| this site | phonemizer wasm | 635,212 B | 224,462 B | 174,668 B |
| this site | synthesis worker | 134,837 B | 44,105 B | 37,994 B |
| **this site, total** | | **16,333,685 B** | **4,513,803 B** | **2,972,905 B** |
| Hugging Face | model | about 63.5 MB (Hub page) | not expected (binary weights) | |
| Hugging Face | configuration | 5.03 kB (Hub page) | | |

What actually goes over the wire from this site depends on the encoding the CDN chooses for each
type; gzip and brotli are what this build's files compress to, not an observation of the CDN
(checking `content-encoding` on the deployed files is a human acceptance step). A second start, a
reload or a later visit with the runtime kept transfers **0 B** from either origin
(`runtime-store.test.ts`; the reuse case of the browser spec).

**Normal pages:** no ordinary page loads any of these files; the snapshot fails the build if a
route's module closure reaches one. In a default build no page carries anything for the voice. Where
the download is on, every page carries the hosts in its Content-Security-Policy `<meta>`: 104 B per
prerendered page, about 40 B gzip (89.6 KB gzip over the 2,252 prerendered pages that carry the
policy), which the worker variant above would remove. The showcase page itself adds
its route to the generated route table (`baseline_js_kb` 99.6 → 99.7).

**Resource contract.** Files that load only after a reader's explicit agreement are an *opt-in
capability* (`OPT_IN_CAPABILITIES`, `#lib/server/perf/opt-in-capabilities.ts`). The snapshot counts
them apart from page delivery: they are left out of `wasm_total_kb`, `model_total_kb` and
`total_client_js_kb`, and held by their own ceiling, `opt_in_capability_kb` (decoded sum). A pattern
that matches no built file, or a declared file that a route closure loads, fails the snapshot, so a
capability cannot quietly become baseline.

## Where the runtime could be served from (compared 2026-12-15)

The runtime is 16.3 MB decoded, but about 3.0 MB brotli on the wire, once per browser and version.
The ONNX Runtime wasm is 91 % of it and, like the phonemizer wasm, byte-identical to its npm file
(SHA-256 `4b884c20…` and `b777cd10…`); the German eSpeak NG subset exists only in this build.

| Host | Browser fetch | Verdict |
|---|---|---|
| This site (now) | same origin | works; bounded by the cutoff rule and the project budget |
| GitHub Releases | refused: neither the `github.com` redirect nor `release-assets.githubusercontent.com` sends `Access-Control-Allow-Origin` (probed) | not usable without a proxy, which is excluded |
| `raw.githubusercontent.com` | `Access-Control-Allow-Origin: *`, `max-age=300` (probed) | needs the binaries committed to a public repository; GitHub offers it for files, not as a CDN; not recommended |
| jsDelivr `/npm/` | not probed (host outside this environment) | **smallest change**: serves the exact npm files with no publication step; terms (2026-10-05) state no bandwidth or request limits; `onnxruntime-web` 1.31.1 unpacks to 150,622,959 B, at jsDelivr's default 150 MB package limit |
| A Hugging Face repository of the owner | as the voice | no new recipient or CSP host; needs the owner to publish the files; 3,000 anonymous resolver requests per 5 minutes per IP |

With the two wasm files from jsDelivr, this site's share of a cold provisioning falls from 2,972,905 B
to about 349,000 B brotli (the subset and the worker; a worker script must be same-origin). The
price: a new recipient of the reader's IP address (Volentio JSD Ltd, UK, over Cloudflare, Fastly and
Gcore; its data processing agreement names the embedding site controller and jsDelivr processor), one
more `connect-src` host, and executable bytes from a third-party origin, acceptable only if the
worker checks a SHA-256 pinned here before compiling them (`wasmBinary`). Not implemented: it is a
hosting change and needs the owner's choice.

## Evidence and its limits

| What | How | Real or mocked |
|---|---|---|
| Provisioning: order, request options, transfers by host, caps, 429/5xx, redirect refusal, configuration refusal, pin refusal, cancel, storage refusal, kept-file re-verification | `provisioning.test.ts` | mocked upstream (injected fetch), real SHA-256 |
| Configuration reading, Piper framing, sentence split | `voice-config.test.ts` | unit |
| Source check: every pin confirmed with anonymous options; removed (404/410/422) told from blocked (403/429/5xx, wrong SHA, oversized, offline); cancel | `source-availability.test.ts` | unit, injected fetch |
| Runtime file removed (404/410) told from blocked (403/429/5xx, offline); the check is a `HEAD`, skipped for a kept file, and creates no cache | `runtime-store.test.ts` | unit |
| Data flow: no outward edge but the source check and the model request, authorization before both, the case derived from state | `data-flow.test.ts`, `tests/browser/read-aloud-showcase.spec.ts` | unit, Chromium |
| No request before agreement or on opening the offer; decline; direct GET without body or cookie; integrity refusal keeps nothing; cancel; 429/503; corrupted kept voice deleted without a request | `tests/browser/read-aloud-showcase.spec.ts` | Chromium, upstream mocked with `page.route` |
| Runtime: phonemizer, ONNX Runtime wasm in a module worker, Web Audio playback | Chromium on the dev server, with a stand-in ONNX model of Piper's inputs and outputs and the pin set to it for the run only (not committed) | real runtime, stand-in model |
| The German subset equals the original files | `espeak-language-subset.test.ts` | unit |
| The production build carries the German subset (715,652 B) and the rewritten loader metadata | build output inspected | real build |
| A site update keeps the voice; the worker drops only its own stale caches | `sw-policy.test.ts`; the corrupted-voice browser case, which failed before the fix because the dev service worker's activation deleted the seeded cache | unit, Chromium |
| Runtime kept once: fetched on the first start, read from the cache afterwards; over-cap or failed fetch keeps nothing; a refused write still starts; older versions pruned | `runtime-store.test.ts` | unit, in-memory Cache Storage |
| A second start after a reload transfers none of the runtime | `tests/browser/read-aloud-showcase.spec.ts` (reuse case) | Chromium on the dev server, real worker and cache, empty stand-in model |
| Cold then warm through the real worker: German phonemized (70 ids for two sentences) and inferred both times; first start 33.6 MB transferred (dev serves the full eSpeak NG package), runtime ready in 530 ms; after a reload 0 B, runtime ready in 96 ms | a scratch script against the dev server (not committed) | real runtime, stand-in model |
| The service worker leaves `no-store` requests to the network | `sw-policy.test.ts` | unit |
| End to end on a local production build (2026-12-15): no request to a third party and no runtime file on page load or on opening the offer; after *Download and verify* two GETs to the Hub and the three runtime files, no request body anywhere; speech played (79,259 samples, RMS 0.13); after a reload every runtime file came from the cache and nothing went to the Hub; with the page open, offline, the kept voice started and spoke; *Delete the voice* removed the cache | a scratch script against `serve-build-output.ts`, upstream served by `context.route` | real build, runtime and cache; stand-in model with its pin swapped in a scratch build (not committed) |
| A reload while offline shows the site's offline page, not the showcase | the same script | real build: the service worker keeps only the offline shell, so offline use needs the page already open |
| End to end on the local acceptance build (2026-12-15, `build:local-acceptance` served by `serve-build-output.ts`): nothing to a third party on load, on opening the offer or on *Not now*; a GitHub 403 with `x-ratelimit-remaining: 0` stopped after one GitHub request with the *source blocked* message, nothing kept; then three GitHub GETs, the worker, three `HEAD`s, two Hub GETs, ready in 863 ms; speech 79,259 samples; reload: no GitHub, Hub or runtime request, runtime start 32 ms; with the page open and the network offline, the kept voice spoke; delete removed the cache; no request body; no policy violation; wrong model bytes refused as *integrity* after the same order | a scratch script, GitHub and the Hub answered by `context.route` | real build, runtime, cache and policy; stand-in model with its pin swapped in a scratch build (not committed) |
| A default production build: download disabled with the notice, a forced click sends nothing, no Hub or GitHub host in the policy, no runtime file and no ONNX Runtime notice in the output | the same script; build output inspected | real build |
| A worker's fetches follow the worker's own policy, not the page's | a scratch page and two workers in Chromium 158 | real browser, Chromium only |
| Opt-in files are counted apart and never load on an ordinary route | `opt-in-capabilities.test.ts`; `snapshot.ts` refuses otherwise | unit, real build |

Not verified here, because `api.github.com` (proxy 403) and `huggingface.co` are outside this
environment's browser network: GitHub's CORS answer and unauthenticated rate limit (60 per hour per
IP, three per provisioning) in a real browser, and the real
download, the redirect host, the configuration's bytes, the model's exact size and the pin itself
(copied from the Hub's file page, not computed from the bytes), real synthesis quality and speed,
peak memory, and other browsers. The first real download on a device proves or refutes the pin: a
mismatch is refused and reported as such.

## Before the first production deploy

Owner-only steps; none is done by this change, and each is outside the repository or a protected
production setting:

0. **Release decision**: the download is off in production builds until `provisioningReleasedFor`
   opens it there, which also raises the ceilings named under *Measured in the production build*.
1. **Production CSP** with `https://api.github.com` and the four Hugging Face hosts in
   `connect-src` accepted (it is site-wide, see *Content Security Policy*).
2. **Firewall cutoff rule** created, disabled, with the path expression above (Project → Firewall →
   Custom rules → *Deny*). Switching it on stops new runtime downloads; the rest of the site stays.
3. **Project budget on `v10r`** with *pause production deployments* (Settings → Billing → Spend
   Management), and the spend watchdog armed (cost safety §11.3). Without them the aggregate
   exposure has no automatic bound below the team limit.
4. **Legal readings** confirmed or overruled: Hugging Face as sole controller of the request data,
   and the Article 50(2) exception without marking (both above, with their evidence).

Then the normal release: squash to `main`, `vr dp` (its gate runs `validate:deploy`; once released,
the production build carries the runtime, and `validate:build` holds it under
`opt_in_capability_kb`).

## Local acceptance on maki

The real voice, heard on ApeDevil's machine, before any release: a production build with the
download switched on, served on `localhost` the way the platform serves it, the real pinned
Thorsten CC0 model fetched from the Hub, nothing deployed. It uses the `v10r` image and its
`node_modules` volume, the placeholder environment (no real credential or database is touched) and a
throwaway browser profile. About 10 minutes, one 63.5 MB download and three GitHub API requests.

**Build and serve** (from the repository on maki, the revision PR #248 names):

```bash
vr down                                    # the dev server shares .svelte-kit and .vercel/output
git fetch origin claude/cloud/227-neural-speech-showcase
git switch claude/cloud/227-neural-speech-showcase && git pull --ff-only
podman run --rm -e NODE_OPTIONS=--max-old-space-size=12288 \
  -v "$PWD":/app -v v10r_node_modules:/app/node_modules -w /app v10r \
  sh -c 'set -a; . ./.env.placeholder; BOT_DETECTION_MODE=live; VERCEL=1; VERCEL_ENV=production; set +a;
         bun install --frozen-lockfile && bun run build:local-acceptance'
podman run --rm -it -p 127.0.0.1:4180:4180 -v "$PWD":/app -v v10r_node_modules:/app/node_modules -w /app v10r \
  sh -c 'set -a; . ./.env.placeholder; VERCEL=1; VERCEL_ENV=production; set +a;
         node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180'
```

If `podman volume ls` names the volume differently, use that name. In a second terminal (any
Chromium-based browser; `localhost` is a secure context, so Cache Storage and Web Crypto work):

```bash
curl -s https://api.github.com/rate_limit | grep -m1 -A3 '"core"'   # does not count; "remaining" should be ≥ 3
google-chrome --user-data-dir=/tmp/v10r-voice-acceptance --no-first-run \
  http://localhost:4180/showcases/read-aloud
```

Open DevTools → Network, tick *Preserve log*, and keep it open throughout.

| Step | Do | Expected |
|---|---|---|
| 1 | Load the page, then *Show the neural voice offer* | Only `localhost:4180` in the log; the offer shows source, license, sizes, *Hosts contacted* and no "switched off" notice (if it does, the build is a default one: rebuild) |
| 2 | *Not now* | No new request; *Show the offer again* brings it back |
| 3 | *Download and verify* | In this order: three `GET api.github.com/…/git/commits/<sha>` (200), the worker chunk, three `HEAD` for the runtime files, `GET` of the `.onnx.json` and the `.onnx` on `huggingface.co` (the model answers 302; note the host it redirects to), the three runtime files; progress; then *Ready*. A wrong pin would stop here as *integrity* |
| 4 | *Speak the sample with the neural voice* | German speech from the Thorsten voice; no request while it speaks; *Measured in this browser* fills in |
| 5 | Reload, open the offer, *Speak the sample* | *Ready* without a download: no request to GitHub, the Hub or the runtime files; the measures say *from this browser's storage* |
| 6 | Network → *Offline*, *Speak the sample* with the page still open | It speaks. (A reload while offline shows the site's offline page: the service worker keeps only the offline shell.) Switch back to *No throttling* |
| 7 | *Delete the voice from this browser* | Application → Cache Storage: `v10r-provisioned-voice-v1` is gone; the offer returns |

Throughout, no request carries a body (Network → a request → *Payload* is absent) and the console
shows no "Refused to connect" line.

**Telling failures apart.** Every failure stops before anything is kept; never retry in a loop
(each attempt costs three of the 60 GitHub requests an IP gets per hour) and never edit a pin to
get past one.

| What the page says | What the log shows | Meaning |
|---|---|---|
| *source could not be verified … not a removal* | `api.github.com` 403 or 429 with `x-ratelimit-remaining: 0` | GitHub rate limit; `rate_limit` above says when it resets |
| the same | `(blocked:other)`, `ERR_BLOCKED_BY_CLIENT` or a failed request | an extension, firewall or network refused it |
| *source … no longer published* | `api.github.com` 404, 410 or 422 | a pinned upstream commit is gone: report it, do not continue |
| *source could not be reached or refused* | a Hub request failed, or the console says "Refused to connect … Content Security Policy" | Hub unreachable, or it redirected to a host outside the policy: note the host |
| *asked to slow down* | Hub 429 | Hub rate limit |
| *sent the download somewhere this page does not trust* | a redirect to a host outside the allow-list | report the host |
| *does not match the fixed SHA-256* | the model downloaded completely | integrity failure: the pin or the upstream bytes changed; report it |
| *runtime file … not found* or *blocked* | `localhost:4180` 404 or a failed `HEAD` | the served build is not the one built: rebuild |

**Cleanup.** Stop the server (Ctrl-C) and close the browser, then
`rm -rf /tmp/v10r-voice-acceptance` (it holds the voice, the runtime and the service worker for
`localhost:4180`; nothing went into the usual profile). `.vercel/output` now holds a switched-on
build; `vr dp` builds afresh before it uploads, so it cannot ship, and `vr up` resumes development
as before. `.env`, the database and the container are untouched.

**After the run**, report: what was heard, the redirect host from step 3, the figures under
*Measured in this browser* (start, model load, compute time per second of audio, heap), and any
row of the failure table met. Then the host list narrows and the release decisions above follow.
