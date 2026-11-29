# Slice 5 — Evidence model and derived maturity (prototype checkpoint)

Authorized by ApeDevil on 2026-11-29 together with the acceptance of Slice 4.1 (from `f9996cd`). This
document is the **prototype checkpoint**: the model, the ledger generation and the derivation, run for
real on three records. Nothing in the registry changes yet. The full migration, Slice 6, a merge and a
deploy each wait for ApeDevil's word.

**Governing objective.** Tell apart what is claimed, implemented, demonstrated, verified and uncertain.
Fewer genuinely verified claims beat a large inventory of unjustified assurances.

## 1. Outcome

| Record | Registry says today | Derived from evidence | Invariants verified | Why not higher |
|---|---|---|---|---|
| `asset-production-engine` | **proven** (hand-set, `verifiedSha 6a2cd80-dirty`) | **demonstrated** | 3 of 6 | same bytes is tested in one Node process only; the inspection invariant is checked in two halves that never meet; "a fixed severity per code" is asserted nowhere |
| `agentic-parametric-modeling` | implemented | **demonstrated** | 7 of 13 (4 of 7 own, 3 of 6 inherited) | one-engine and same-bytes in one process only; "never logged" has no test; service separation checks the catalogue, not identity or limits; the showcase has no executed check |
| `mcp-authorization` | implemented | **demonstrated** | 2 of 6 | per-user quotas and "no secret logged" have no test; JSON refusals checked for the 401 only; revocation's one transaction is not asserted |

None of the three is proven. The one record the registry calls proven is the clearest case of the
problem D-08 names: its tests are good, but they do not cover every invariant the record states. The
two records the registry undersells (`implemented`) are shown working by 23 passing checks between them.

Numbers come from `bun run patterns:evidence` on this branch (ledger generated 2026-11-29, 25 entries:
23 passed, 1 unavailable, 1 not-run; 124 test results matched, a test counted once per entry that names it). The files are
[`verification-ledger.json`](../../../../pattern-library/evidence/verification-ledger.json) and
[`maturity-derivation.json`](../../../../pattern-library/evidence/maturity-derivation.json), both
generated.

## 2. The nine facets, and where each lives

| Facet | Question | Prototype location |
|---|---|---|
| Reference | Which artefact? | `PatternEvidence.ref`: a file and, for a test file, the test or describe titles in it; or a route |
| Type | What kind of evidence? | `PatternEvidence.kind` (`PATTERN_EVIDENCE_KINDS`): `unit-test`, `db-test`, `browser-test`, `workflow-run` (machine), `measurement`, `showcase`, `live-check`, `conformance-check` |
| Scope | What does it verify? | `covers.invariants` (invariant keys, each full or `partial` with what it leaves out) and `covers.claims` (capability, integration, infrastructure, security, performance, environment), plus `environments`. Authored by reading the test, never inferred from the file being referenced |
| Result | Did it pass? | the generated ledger: passed, failed, skipped, not-run, unavailable, expected-failure; stale is computed at derivation |
| Provenance | Who produced it? | `LedgerEntry.provenance`: `cloud` (a cloud session run), `local` (the container), `human` (a live check), plus the command |
| Content identity | About which code? | `LedgerEntry.contentIdentity`: sha256 over the bounded file set (§5) |
| Freshness | Still about this code and this meaning? | today's identity equals the recorded one, and every covered invariant's text digest equals today's |
| Applicability | Does it count for this record? | fresh, passed, declared under this record (or another record's test with an explicit `sharedScope.why`) |
| Derived maturity | How mature? | `deriveMaturity`; the registry would hold no maturity at all after the migration |

The declaration is an overlay file for the prototype,
[`prototype-evidence.json`](../../../../pattern-library/evidence/prototype-evidence.json), so the
registry is untouched until the migration. Types and checks: `pattern-library/evidence/`
(`evidence-model.ts`, `content-identity.ts`, `derive-maturity.ts`).

Names: Architecture Engineering already owns `EvidenceKind` / `EVIDENCE_KINDS` for its own (different)
vocabulary, so the pattern library's are `PatternEvidenceKind` / `PATTERN_EVIDENCE_KINDS`
(`docs/naming.md`). The target ontology's earlier suggestion to share AE's kinds is withdrawn: the sets
differ (`workflow-run`, `conformance-check`), and one name per concept wins.

## 3. Stable invariant ids

- Each invariant gets a kebab-case **key** scoped to its record: `asset-production-engine#same-bytes`.
  The key is authored once; the registry's invariant text stays the authority for the meaning.
- **Reorder-safe:** keys match texts, not positions (tested: reversing the list changes nothing).
- **A meaning change invalidates its evidence.** The ledger stores a digest of each covered invariant's
  text. Two layers:
  1. A registry invariant reworded without its key being updated fails the declaration check (the key no
     longer matches any text, and the new text has no key). Fail-closed; tested.
  2. Once the key is reassessed to the new text, every ledger result recorded against the old text is
     stale until the check runs again. Run on the real files (§7).
- **Inherited invariants keep their origin key.** `agentic-parametric-modeling` inherits six invariants
  as `asset-production-engine#…`. Only the specialization's own evidence can cover them: the
  derivation is never handed a generalization's evidence. A generalization's test counts for a
  specialization only through an entry of the specialization with `sharedScope.why`; one such entry
  exists (the core-boundary scan, which reads `modeling/` too). The declaration check refuses a test
  the registry lists under another record without that reason (tested).

## 4. The verification ledger

`bun run patterns:evidence` (script `scripts/patterns/verify-evidence.ts`):

1. checks the declaration against the registry (keys, texts, ids, showcases, shared scope);
2. runs `vitest run <every unit/db evidence file> --reporter=json` once;
3. maps each evidence entry to the executed tests by its declared titles (exact test or describe title);
4. writes one ledger entry per non-showcase evidence: result, counts, failure messages, covered scope,
   runner/runtime/platform/environments, timestamp, content identity, invariant digests, provenance,
   limitation;
5. derives maturity with today's identities and writes `maturity-derivation.json`.

`--derive` re-derives from the committed ledger without running anything, so staleness shows up the
moment code changes.

Rules the script enforces:

- **A missing result is never success.** No entry → `not-run`. A declared title that matched no executed
  test → the whole entry is `not-run`, naming the title. This caught a real authoring error on the
  first run: seven declared titles were prefixes of the real ones, and one entry had been passing on its
  remaining titles alone. Prefix matching is gone; every declared title must run.
- **Expected failures are not proof.** Tests declared with `it.fails` / `test.fails` are counted as
  expected failures; an entry with only those is `expected-failure`.
- **Failures stay visible**, with the first line of each message, as health findings.
- A partly skipped entry is `skipped`, not passed.
- Runners outside vitest are recorded as what they are: the Playwright spec for `/showcases/3d/produce`
  is `unavailable` (exists, not run by this runner); the check of `/showcases/3d/mcp` is `not-run`
  (no such spec has ever existed).
- **Never edited by hand.** Both files say so; they are only ever rewritten by the script.

## 5. Content identity and its limits

The bounded file set of one evidence entry: the record's `code` refs (a directory expands to its source
files, **excluding** `*.test.ts`/`*.spec.ts`), the evidence's own file, its `dependsOn` files, and the
evidence entry itself (so a changed `covers` invalidates the result). Each file contributes
`path␀sha256(content)`; the identity is sha256 of the sorted lines. A missing path contributes
`path␀missing`. Commit SHAs are not used. The ledger is never an input (no circular digest); invariant
meaning is tracked separately per invariant, so a reworded invariant stales exactly the results about it.

Found while running it:

- With test files inside a directory ref, a comment added to `modeling.test.ts` staled all eight
  `asset-production-engine` results. Tests are now hashed only as the ref of the evidence that runs them.
- With only its own code refs, an edit to `engine.ts` staled nothing of `agentic-parametric-modeling`,
  although every model runs through the engine. The specialization's entries now declare
  `dependsOn: ["src/lib/asset-production"]` explicitly (and the account check declares the
  authorization modules it runs). Not inferred from imports.

Limits, stated:

- A dependency named neither under the code refs nor in `dependsOn` is invisible.
- A directory ref is coarse: any change inside it stales every result about it. Coarse, never silent.
- Installed package versions, lockfile and runtime config are not hashed; the ledger records the runner
  and runtime instead. Hashing `bun.lock` would stale everything on every dependency bump.
- The scope (`covers`) is authored judgement about what a test asserts; the model makes it explicit and
  reviewable, not automatic.

## 6. Derived maturity, per kind

Per invariant (own and inherited): **verified** when an applicable passing machine check of this record
covers it fully; **partial** when applicable checks cover it only partly; otherwise **unverified**.

Patterns and workflows:

```text
proven        ⇔ code refs ∧ ≥ 1 invariant ∧ every invariant (own + inherited) verified
demonstrated  ⇔ code refs ∧ some applicable passing evidence: a machine check covering an invariant or a
                 stated claim, a showcase whose executed check passed, a measurement, a live check
implemented   ⇔ code refs, nothing applicable
planned       ⇔ no code refs
```

Principles: `demonstrated` with applicable conformance evidence (a conformance check, or a machine check
that asserts the principle), otherwise `planned`. Never implemented or proven: a principle is applied,
not built.

Never proven from: a file existing, a showcase, a proven generalization, an unrelated test (a passing
check that covers nothing demonstrates nothing), a historic date, or having no invariants. **Health is
separate**: failed, stale, not-run, skipped, unavailable, expected-failure and unverified-showcase are
reported beside the maturity and never folded into it.

## 7. Negative fixtures

Synthetic, in `pattern-library/evidence/derive-maturity.test.ts` (26 tests, all passing):

| Fixture | Derived | Health |
|---|---|---|
| All invariants covered by passing, fresh machine checks (positive) | proven | none |
| Newer failure after an older pass | demonstrated | failed |
| Test exists, not executed | demonstrated (1 of 2) | not-run |
| Nothing recorded | implemented | not-run × 2 |
| skipped / failed / unavailable / not-run / expected-failure | not proven | that state, visible |
| Stale content identity | demonstrated | stale |
| Invariant meaning changed | demonstrated; the other invariant stays verified | stale, naming the invariant |
| Partial coverage | demonstrated | gap named |
| Generalization's passing check, specialization's inherited invariant | demonstrated | inherited invariant unverified |
| Inherited invariant covered by the specialization's own check | proven | none |
| Showcase, no executed check | implemented | unverified-showcase |
| Showcase whose browser check passed | demonstrated; proves no invariant | none |
| Passing check covering nothing | implemented | none |
| No invariants, a passing claim | demonstrated, "declares no invariant" | none |
| Measurement over both invariants | demonstrated; verifies none | none |
| No code refs | planned | — |
| Principle without / with conformance | planned / demonstrated | — |

On the real prototype files (each probe restored afterwards; not committed):

| Probe | Result |
|---|---|
| A comment appended to `engine.ts`, `--derive` | engine: demonstrated → **implemented**, 7 stale; modeling: 7 → 1 verified (only the account check, which does not run the engine), 9 stale |
| A comment appended to `modeling.test.ts` | engine unchanged; modeling: 5 of its entries stale, 7 → 3 verified |
| A registry invariant of `mcp-authorization` reworded, key not reassessed | declaration check fails: key without text, text without key |
| Same rewording, key reassessed | `mcp-authorization/challenge` stale: "the meaning of mcp-authorization#bearer-challenge changed since it ran: reassess"; 2 → 1 verified |
| The showcase `/showcases/3d/mcp` | unverified-showcase in every run (its check does not exist) |

## 8. What the evidence says, record by record

`asset-production-engine` — verified: strict request (17 refusal tests), budget before build (exact
estimate at every bound, refusal from the estimate), framework-free core (static import scan). Partial:
same bytes (one Node process; the worker and JavaScriptCore paths are not run), inspection (the Khronos
validator and read-back in `glb.test`, mesh findings in `inspect.test`; no single check runs both on one
output), findings without bytes (no bytes on refusal, cancel, deadline; fixed severity per code asserted
nowhere). The browser spec for `/showcases/3d/produce` exists but is not part of this runner.

`agentic-parametric-modeling` — verified: definition not code, refused before the kernel, nothing stored
(stateless modification and m1 links), requires an account (the authorization suite's test against
`/api/mcp/3d`, shared with a stated reason), and of the inherited: strict request, budget, framework-free
core. Partial: one engine, same bytes, inspection (read-back only, no Khronos run on modeling output),
findings without bytes, separate service (catalogue only). Unverified: never logged.

`mcp-authorization` — verified: bearer challenge, unverified names. Partial: JSON refusals, revocation on
the next request. Unverified: per-user quotas, no secret logging. The authorization-page and
returnTo checks pass and are recorded as security and integration claims; they cover no invariant as
written, which is itself a finding for the migration (the page's tamper, expiry and replay refusals
deserve an invariant).

## 9. The full migration (proposed, not started)

1. Keys and evidence move into the registry: `invariants: [{key, text}]`, `evidence[]` per record;
   `tests`, `showcases`, `maturity`, `verifiedAt`, `verifiedSha` removed; the overlay file is deleted.
2. Every surface reads derived maturity from one projection: registry consumers, `search_patterns`'
   maturity filter, the Pattern MCP and its bundle, skills, generated pattern pages, the catalog, Studio
   and showcase links, `README`/`CLAUDE.md` copy (which stops calling records "proven"), the RAG
   documents.
3. `patterns:evidence` joins `validate` (its vitest run is the same tests `validate` already runs; the
   ledger can be produced from that run's JSON report instead of a second run).
4. Browser evidence: either a Playwright lane writes its own ledger entries, or browser evidence stays
   `unavailable` in the cloud and is recorded locally with provenance `local`.
5. Live checks for MCP 3D, MCP authorization and A2A as `live-check` entries with provenance `human`.
6. Release-blocking checklist items stay as they are ([release-checklist.md](./release-checklist.md)).

Expected effect: most of the 124 bulk-stamped "proven" records become `demonstrated` or `implemented`.
That is the intended outcome, not a regression.

## 10. Limitations

- Three records only. The coverage judgements (`covers`, `partial`) were authored by reading the tests;
  a second reader may grade one or two differently. They are explicit in one file for that review.
- The ledger was produced in a cloud session (provenance `cloud`), not the gate: `patterns:evidence` is
  not yet part of `validate`.
- Playwright and live checks were not run; they are recorded as unavailable or not-run, not as passed.
- `.fails` detection is a source scan for `it.fails(` / `test.fails(` with a literal title.
- Content identity limits as in §5.

## 11. Slice 4.1 acceptance and corrections (delivered in the same push)

Recorded in [slice-4-1.md §12](./slice-4-1.md#12-acceptance-and-targeted-corrections): the capability
ownership corrections (`agentic-parametric-modeling`'s MCP capabilities and four similar cases), the
regression test that consuming third-party MCP servers adopts neither the modeling record nor the Pattern
MCP, the narrow ownership lint, the five evaluator findings, and the post-correction regression benches
reported apart from the unchanged independent evaluation.
