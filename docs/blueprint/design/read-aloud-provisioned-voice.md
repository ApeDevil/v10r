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
   German eSpeak NG data, about 16 MB decoded) and the model. The fixed sample is split into
   sentences, phonemized, framed as Piper does (`^ _ … $`) with the voice's own phoneme map,
   inferred, and played through Web Audio. The audio is neither kept nor sent.
6. On a later visit, opening the offer re-reads the kept files and re-verifies them before use; a
   mismatch deletes the cache and says so. *Delete the voice from this browser* deletes it.

The kept voice is not permanent. The browser may evict it under storage pressure (the page asks for
no persistent storage), the reader can clear site data, and signing out of this site clears it with
`Clear-Site-Data: "storage"`. A site update does not: the service worker drops only its own caches of
earlier builds (`isStaleWorkerCache` in `#lib/pwa/sw-policy.ts`); before this prototype it dropped
every cache on the origin at each activation. The runtime files are immutable assets, so the service
worker keeps them in its build cache like any other and a new build fetches them again.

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
| Storage | one cache, two entries, deleted on request, on a failed check or on sign-out; the runtime additionally sits in the service worker's build cache |
| Threads | `numThreads = 1` (the site is not cross-origin isolated) |

### Measured in the production build

`NODE_ENV=production`, `scripts/perf/snapshot.ts --check`, against the ceilings before this change:

| Ratchet | Measured | Ceiling before | Cause |
|---|---|---|---|
| `wasm_total_kb` | 16,220.6 | 1,111 | ONNX Runtime wasm (14,848,852 B; about 3.8 MB gzip on the wire) and the phonemizer wasm, both lazy |
| `model_total_kb` | 8,297.4 | 7,675 | the German eSpeak NG data (715,652 B), classed as model data |
| `total_client_js_kb` | 2,782.3 | 2,729.4 | the synthesis worker (42.8 KB gzip, lazy) and the page (9.7 KB) |
| `baseline_js_kb` | 99.7 | 99.6 | the new route's entry in the generated route table |
| `doc_total_kb` | 38,023.7 | 37,850 | this document and the showcase page in three locales, and as Markdown |
| `data_total_kb` | 12,283.3 | 12,250 | the pages' data in three locales and one search entry per locale (the ru shard now sits at its 50.8 KB ceiling) |

Every other ratchet holds. The raises are proposed at the narrowest fit in `budgets.json` and need
the owner's approval. No visitor downloads the runtime unless they agree to the voice; the heavy
figures are inventory, not per-view transfer.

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
4. Reload, open the offer: the kept voice is re-verified and ready without a download.
5. *Delete the voice*; the cache is gone (Application panel, Cache Storage).
6. Repeat on Firefox and Safari; on a phone, note memory and time.
