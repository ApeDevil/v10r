---
title: "Object storage adapter"
description: "Stores files such as pictures and documents in the cloud."
category: "Databases & Storage"
---

# Object storage adapter

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** Databases & Storage · **Tier:** light · **Maturity (derived):** demonstrated (health: 3 unverified-showcase) · **Risk:** medium — external managed service (Cloudflare R2)

S3-compatible object storage on Cloudflare R2, accessed via @aws-sdk/client-s3 with presigned URLs for direct client uploads and downloads.

**When to use:** Use when the app needs to store or serve user files without routing large payloads through the server.

**Capabilities:** object storage · presigned urls

[Explore its composition, dependencies, evidence and adoption plan](/ontology/object-storage-adapter)

**Needs:** required object-storage · v10r's implementation uses relational-db

## Avoid when

- The store is not R2: set endpoint, path style and region, and requestChecksumCalculation 'WHEN_REQUIRED'

## Docs

- [docs/stack/data/r2.md](/docs/stack/r2) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/data/r2.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/data/r2.md))

## Code

- `src/lib/server/store/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/store) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/store))
- `src/lib/server/showcases/store/mutations.ts` — Signs type and length into an upload address ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/store/mutations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/store/mutations.ts))
- `src/lib/server/showcases/store/queries.ts` — Signs downloads ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/store/queries.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/store/queries.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/store/blog/upload-issuance.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A presigned upload address signs content-length, content-type and host. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/store/blog/upload-issuance.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/store/blog/upload-issuance.test.ts))

## Proof

- [`/showcases/db/storage/connection`](/showcases/db/storage/connection)
- [`/showcases/db/storage/objects`](/showcases/db/storage/objects)
- [`/showcases/db/storage/transfer`](/showcases/db/storage/transfer)

## Relationships

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Built on by**

- [File uploads](/docs/pattern-library/file-uploads)

**Referenced by**

- [Portable workspace](/docs/pattern-library/portable-workspace)


---

_Machine-readable record: `object-storage-adapter` in `pattern-library/registry.json`._
