---
title: "File uploads"
description: "Direct-to-storage uploads: the server checks type and size, signs a one-object address and a ticket, and records the file only after reading back what was…"
category: "Forms & Validation"
---

# File uploads

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Forms & Validation · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 2/4 invariants verified, 2 partial · **Risk:** medium — accepts user files; the store enforces type and size through the signature

Direct-to-storage uploads: the server checks type and size, signs a one-object address and a ticket, and records the file only after reading back what was stored.

**When to use:** Use when signed-in users upload images or models that the app stores and later serves.

**Capabilities:** file uploads · signed upload tickets

[Explore its composition, dependencies, evidence and adoption plan](/ontology/file-uploads)

**Needs:** required object-storage · v10r's implementation uses relational-db

## Avoid when

- Anonymous uploads, or files whose content must be verified: the type is the client's signed claim, not read from the bytes.

## Alternatives

- **Post the file through your own server** — prefer when files are small and must be inspected or changed before they are stored

## Docs

- [docs/stack/data/r2.md](/docs/stack/r2) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/data/r2.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/data/r2.md))

## Code

- `src/lib/server/store/blog/` — mutations.ts signs the one-object address and the ticket; guards.ts holds the limits ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/store/blog) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/store/blog))
- `src/routes/api/blog/assets/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/api/blog/assets) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/api/blog/assets))
- `src/lib/server/store/blog/mutations.ts` — Signs the address and the ticket, reads the object back ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/store/blog/mutations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/store/blog/mutations.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/store/blog/upload-ticket.test.ts` (1 selected test group) — verifies (passed, current) · covers ticket-names-one-upload · claims: verifyUploadTicket returns the issuance claims and refuses a ticket presented by another user, for another key, expired, forged, signed for another purpose, or with its bound user swapped. The ticket carries the size limit chosen at issuance (50 MB for a model MIME, 10 MB for an image) rather than a re-derived one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/store/blog/upload-ticket.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/store/blog/upload-ticket.test.ts))
- unit-test `src/lib/server/store/blog/upload-issuance.test.ts` (1 selected test group) — verifies (passed, current) · covers type-and-size-signed (partly), server-names-the-object · claims: The signed address covers content type and length, and the object's name and extension never come from the caller's file name. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/store/blog/upload-issuance.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/store/blog/upload-issuance.test.ts))
- unit-test `src/routes/api/blog/assets/asset-lifecycle.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers recorded-after-reading-back (partly) · claims: Confirming refuses and deletes an object of another type or too many bytes, and refuses another user's ticket. Deleting an asset a post still shows keeps its object; a store failure after the row is gone does not fail the request. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/blog/assets/asset-lifecycle.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/blog/assets/asset-lifecycle.test.ts))

## Proof

- [`/showcases/db/storage/transfer`](/showcases/db/storage/transfer)

## Invariants

- `ticket-names-one-upload` [verified] A confirmation counts only with a ticket the server signed for this user, this object and a short time.
- `type-and-size-signed` [partially verified] The upload address is signed for one content type and one length, so the store refuses any other file.
- `server-names-the-object` [verified] Name and extension of the stored object come from the server, never from the visitor’s file name.
- `recorded-after-reading-back` [partially verified] A file is recorded only after the server read type and size of what was stored; a wrong object is deleted.

## Emulation notes

- Many signers leave content type and length out of the signature unless you name them as signed headers. Read the signed address and look for both.
- Allow a fixed list of types that maps to extensions. SVG is a document that can run script; leave it out or serve it as a download.
- Uploads that nobody confirms stay in the store. Sweep them, or let the store expire a prefix.
- The browser needs a CORS rule on the bucket for the PUT and for the content-type header; this is the usual first failure.
- Behind a small body limit (serverless functions often take 4.5 MB) this direct way is the only one for large files.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Object storage adapter](/docs/pattern-library/object-storage-adapter) — Processed files persist through the S3-compatible storage adapter; any object store satisfies it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `file-uploads` in `pattern-library/registry.json`._
