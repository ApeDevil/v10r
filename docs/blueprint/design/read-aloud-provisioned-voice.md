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
3. On agreement the browser fetches the configuration, then the model, from `huggingface.co`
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

Releasing the download to the public is a separate switch, `PROVISIONING_RELEASED`
(`provisioning-release.ts`): on in the dev server, off in a production build, where the offer and
the flow are shown with the download disabled and the reason stated. It stays off until the owner
decides the open questions below.

### The language subset

The phonemizer package ships eSpeak NG data for every language (18 MB). `espeakLanguageSubset('de')`
(`scripts/build/espeak-language-subset.ts`, a Vite plugin in the client and worker builds) keeps the
phoneme tables (`phondata`, `phonindex`, `phontab`, `intonations`), `de_dict` and `lang/gmw/de`
(715,652 B), emits them as an asset and rewrites the loader's file list. The dev server pre-bundles
the loader before a transform can see it, so it serves the full package. `espeak-language-subset.test.ts`
holds the subset byte for byte against the original.

### Content Security Policy

`connect-src` gains `https://huggingface.co` and the Hub's file hosts `cas-bridge.xethub.hf.co`,
`cdn-lfs.hf.co` and `cdn-lfs-us-1.hf.co` (`PROVISIONED_VOICE_HOSTS`). A resolve URL answers with a
redirect to one of those; which one serves this repository was not observable here (the Hub is
outside this environment's network). This is a site-wide relaxation of `connect-src` for fetches;
it adds no script source (`'wasm-unsafe-eval'` and `worker-src 'self' blob:` were already set).
It needs the owner's approval.

## Rights, privacy and AI Act findings

Dated 2026-12-14; read from the primary sources linked. None of this is legal advice or clearance.

- **Hugging Face terms** ([terms of service](https://huggingface.co/terms-of-service), effective
  2022-09-15): content downloaded is "at your own risk and subject to these Terms and/or the terms
  accompanying such Content"; an open-source license accompanying content is not overridden. No
  clause on hotlinking or third-party sites fetching files was found; the Supplemental Terms (a
  separate document) were not read. Governing law New York.
- **Rate limits** ([Hub rate limits](https://huggingface.co/docs/hub/rate-limits), table "in
  September '25"): anonymous resolver requests 3,000 per 5 minutes per IP, "subject to change";
  exceeding answers 429. An egress allowance exists per plan; none is published for anonymous
  users. Each reader's browser downloads once with its own IP, so the site's traffic does not pool,
  but free distribution must not be read as unlimited.
- **Privacy** ([Hugging Face privacy policy](https://huggingface.co/privacy), effective 2023-03-28):
  Hugging Face collects the IP address, session date and location, and device and browser data,
  processes them in the United States and names Hugging Face SAS (Paris) as EU establishment. The
  policy does not name the EU–US Data Privacy Framework or standard contractual clauses.
- **GDPR (open):** the request goes from the reader's browser to Hugging Face, on the reader's
  agreement, and this site never receives the bytes. Whether the site is a (joint) controller for
  that transmission, as for embedded third-party content (CJEU C-40/17 *Fashion ID*), and on which
  legal basis, is for the owner to decide; the offer names the recipient, the data and the country.
- **TDDDG § 25:** keeping the voice in the browser is storage in the end user's terminal equipment.
  § 25 (2) no. 2 exempts storage strictly necessary to provide a service the user expressly
  requested; the download and the kept voice exist only on the reader's request. Reading
  `caches.has` on opening the offer is access in the same sense, after the reader asked for the
  offer. The owner decides whether this reading holds.
- **AI Act, Article 50** (applies from 2026-08-02; Commission guidelines of 2026-07-20, as
  [summarized by DLA Piper](https://www.dlapiper.com/insights/publications/2026/08/the-eus-new-guidelines-on-ai-transparency)):
  50(2) asks providers of systems generating synthetic audio to mark outputs machine-readably;
  50(4) asks deployers to disclose deepfakes. The guidelines treat accessibility formatting as
  standard editing and give cloning a specific person's voice as a deepfake example; a generic voice
  reading a human-written text is not addressed directly. The voice is one real person's, used under
  the speaker's CC0 release; the page says it is synthetic speech, not a recording. Whether the site is a
  provider or deployer here, and whether the played audio needs a machine-readable mark, is open.
- **Licenses:** voice CC0 1.0 (Thorsten Müller). ONNX Runtime Web MIT. `@diffusionstudio/piper-wasm`
  declares MIT, but its wasm and data contain eSpeak NG, GPL-3.0-or-later; serving them is
  distributing GPL object code and data, which carries the obligation to offer the corresponding
  source (the build recipe names `rhasspy/espeak-ng` and `wide-video/piper-phonemize` at unpinned
  `--depth 1` heads, so the exact source revision is not recorded by the package). Whether the
  site's own script, which calls the module in a worker, forms a combined work is open. The licenses
  are listed by the build's third-party license collection.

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

`NODE_ENV=production`, `scripts/perf/snapshot.ts --check`, against the ceilings on `main` before this
change, with the opt-in capability counted apart:

| Ratchet | Measured | Ceiling before | Cause |
|---|---|---|---|
| `opt_in_capability_kb` (new) | 15,950.9 | none | the four runtime files above, decoded; loaded only after agreement |
| `wasm_total_kb` | 1,099.5 | 1,111 | unchanged: the runtime wasm is counted under the opt-in ceiling |
| `model_total_kb` | 7,598.5 | 7,675 | unchanged: the eSpeak NG data is counted under the opt-in ceiling |
| `total_client_js_kb` | 2,740.2 | 2,729.4 | the showcase page and its lazy voice code (the worker is counted under the opt-in ceiling) |
| `baseline_js_kb` | 99.7 | 99.6 | the new route's entry in the generated route table |
| `doc_total_kb` | 38,070.8 | 37,850 | this document and the showcase page in three locales, and as Markdown |
| `data_total_kb` | 12,301.4 | 12,250 | the pages' data in three locales and one search entry per locale (the ru shard sits at its 50.8 KB ceiling) |

Every other ratchet holds. The raises are set at the narrowest fit in `budgets.json` and need the
owner's approval; the strict baseline and overall ceilings are not loosened for the capability.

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
| `PROVISIONING_RELEASED` off | the offer: no page asks for the files | already in place; needs a build and `vr dp` |
| Spend limit and spend watchdog | the whole bill | existing aggregate bound ([cost safety §1](../../stack/ops/cost-safety.md#1-money)) |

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
- **Aggregate bound:** the spend limit and the watchdog, unchanged. Nothing here adds a quota system
  or a paid feature.

**Anonymous or signed-in provisioning** is the owner's decision. Recommended: anonymous, because
signing in neither bounds cost nor protects a public static file, while it would put a function and
an account in front of a feature that is meant to work without either.

## Transfer by origin and normal-page impact

One complete provisioning, first time, from the production build (`snapshot.ts`, table *opt-in
capability transfer*):

| Origin | File | Decoded | gzip | brotli |
|---|---|---|---|---|
| this site | ONNX Runtime wasm | 14,848,852 B | 3,878,250 B | 2,449,236 B |
| this site | German eSpeak NG data | 715,652 B | 367,204 B | 311,250 B |
| this site | phonemizer wasm | 635,212 B | 224,462 B | 174,668 B |
| this site | synthesis worker | 133,957 B | 43,885 B | 37,727 B |
| **this site, total** | | **16,333,673 B** | **4,513,801 B** | **2,972,881 B** |
| Hugging Face | model | about 63.5 MB (Hub page) | not expected (binary weights) | |
| Hugging Face | configuration | 5.03 kB (Hub page) | | |

What actually goes over the wire from this site depends on the encoding the CDN chooses for each
type; gzip and brotli are what this build's files compress to, not an observation of the CDN
(checking `content-encoding` on the deployed files is a human acceptance step). A second start, a
reload or a later visit with the runtime kept transfers **0 B** from either origin
(`runtime-store.test.ts`; the reuse case of the browser spec).

**Normal pages:** no ordinary page loads any of these files; the snapshot fails the build if a
route's module closure reaches one. The only byte every page carries is the Content-Security-Policy
`<meta>`: the four Hub hosts add 104 B per prerendered page, about 40 B gzip (measured over the
2,252 prerendered pages that carry the policy, 89.6 KB gzip in all). The showcase page itself adds
its route to the generated route table (`baseline_js_kb` 99.6 → 99.7).

**Resource contract.** Files that load only after a reader's explicit agreement are an *opt-in
capability* (`OPT_IN_CAPABILITIES`, `#lib/server/perf/opt-in-capabilities.ts`). The snapshot counts
them apart from page delivery: they are left out of `wasm_total_kb`, `model_total_kb` and
`total_client_js_kb`, and held by their own ceiling, `opt_in_capability_kb` (decoded sum). A pattern
that matches no built file, or a declared file that a route closure loads, fails the snapshot, so a
capability cannot quietly become baseline.

## Evidence and its limits

| What | How | Real or mocked |
|---|---|---|
| Provisioning: order, request options, transfers by host, caps, 429/5xx, redirect refusal, configuration refusal, pin refusal, cancel, storage refusal, kept-file re-verification | `provisioning.test.ts` | mocked upstream (injected fetch), real SHA-256 |
| Configuration reading, Piper framing, sentence split | `voice-config.test.ts` | unit |
| Data flow: no outward edge but the model request, authorization before it, the case derived from state | `data-flow.test.ts`, `tests/browser/read-aloud-showcase.spec.ts` | unit, Chromium |
| No request before agreement or on opening the offer; decline; direct GET without body or cookie; integrity refusal keeps nothing; cancel; 429/503; corrupted kept voice deleted without a request | `tests/browser/read-aloud-showcase.spec.ts` | Chromium, upstream mocked with `page.route` |
| Runtime: phonemizer, ONNX Runtime wasm in a module worker, Web Audio playback | Chromium on the dev server, with a stand-in ONNX model of Piper's inputs and outputs and the pin set to it for the run only (not committed) | real runtime, stand-in model |
| The German subset equals the original files | `espeak-language-subset.test.ts` | unit |
| The production build carries the German subset (715,652 B) and the rewritten loader metadata | build output inspected | real build |
| A site update keeps the voice; the worker drops only its own stale caches | `sw-policy.test.ts`; the corrupted-voice browser case, which failed before the fix because the dev service worker's activation deleted the seeded cache | unit, Chromium |
| Runtime kept once: fetched on the first start, read from the cache afterwards; over-cap or failed fetch keeps nothing; a refused write still starts; older versions pruned | `runtime-store.test.ts` | unit, in-memory Cache Storage |
| A second start after a reload transfers none of the runtime | `tests/browser/read-aloud-showcase.spec.ts` (reuse case) | Chromium on the dev server, real worker and cache, empty stand-in model |
| Cold then warm through the real worker: German phonemized (70 ids for two sentences) and inferred both times; first start 33.6 MB transferred (dev serves the full eSpeak NG package), runtime ready in 530 ms; after a reload 0 B, runtime ready in 96 ms | a scratch script against the dev server (not committed) | real runtime, stand-in model |
| The service worker leaves `no-store` requests to the network | `sw-policy.test.ts` | unit |
| Opt-in files are counted apart and never load on an ordinary route | `opt-in-capabilities.test.ts`; `snapshot.ts` refuses otherwise | unit, real build |

Not verified here, because `huggingface.co` is outside this environment's network: the real
download, the redirect host, the configuration's bytes, the model's exact size and the pin itself
(copied from the Hub's file page, not computed from the bytes), real synthesis quality and speed,
peak memory, and other browsers. The first real download on a device proves or refutes the pin: a
mismatch is refused and reported as such.

## Human acceptance

On a desktop browser with the dev server (download is on there):

1. Open `/showcases/read-aloud`; in the network panel, nothing goes to a third party; open the
   offer: still nothing.
2. *Download and verify*: two requests to `huggingface.co` (and its file host), progress, then
   Ready. Note the host the model came from and the figures under *Measured in this browser*.
3. *Speak the sample*: German speech; no request while it speaks.
4. Reload, open the offer, *Speak the sample*: the kept voice is re-verified and ready; the network
   panel shows no request to Hugging Face and none for the runtime files, and *Measured in this
   browser* lists each runtime file as *from this browser's storage*.
5. Only once provisioning is released (the download is off in production builds): after a later
   unrelated deployment, repeat step 4 on the deployed site: still no transfer. On the first
   deployed download, note the `content-encoding` of the three runtime
   files and the host that served the model.
6. *Delete the voice*; the cache is gone (Application panel, Cache Storage).
7. With the firewall cutoff rule switched on: pages and native Read aloud still work; a new start
   says the voice is unavailable; a browser that keeps the runtime still speaks.
8. Repeat on Firefox and Safari; on a phone, note memory and time.
