# Object storage: adoption guide

Packages: `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`. Read `index.ts` and `errors.ts` in `src/lib/server/store`, and
`mutations.ts` and `queries.ts` in `src/lib/server/showcases/store`, which the card does not name.

```ts
new S3Client({
  region: 'auto',                                  // R2; other stores want their own, such as us-east-1
  endpoint, forcePathStyle: true,                  // needed for localhost and most stores other than R2
  credentials: { accessKeyId, secretAccessKey },
  requestChecksumCalculation: 'WHEN_REQUIRED',     // else the checksum of an empty body is signed into the upload address
  maxAttempts: 2,
});
getSignedUrl(client, new PutObjectCommand({ Bucket, Key, ContentType, ContentLength }), {
  expiresIn: 300,
  signableHeaders: new Set(['host', 'content-type', 'content-length']),   // the type is left out by default
});
```

1. Check type and size before signing: an allowlist, a whole number from 1 to the limit. The signature then binds the client to both.
   The client sends the signed `Content-Type`; a browser or `fetch` sets the length itself.
2. Refuse keys with empty, `.` or `..` segments: clients shorten such addresses.
3. Every call gets `AbortSignal.timeout(8000)` as `abortSignal`; it covers retries and all pages. The SDK has no limit of its own.
4. List with `paginateListObjectsV2`. One answer holds at most 1,000 keys.
5. Errors by `$metadata.httpStatusCode`: 401 and 403 `credentials`, 404 `not_found` (but `NoSuchBucket` is `credentials`), 429 and from 500 `unavailable`.
   No status at all means nobody answered: also `unavailable`. `HEAD` has no body, so names such as `AccessDenied` are missing there.
6. Without settings build no client; each call rejects. Never throw while the module loads.
7. A test store must verify signatures, or it accepts what a real one refuses. The npm package `s3rver` does not check the signed type.

**Ignore**: the `showcase/` prefix, the 20-object limit, the upload ticket (record `file-uploads`), the Postgres rows.
A browser upload also needs a CORS rule on the bucket.

**Added from the retest, not tested again**

- `HEAD` in a missing bucket cannot be told from a missing file.
- Decide which error a refused key gives.
- `../checks/s3-stub.mjs` is a test store that verifies signatures.
- The tried guide also said that v10r's `classifyS3Error` calls lost connections `unknown`. #405 has fixed that; `createStorageClient` in `index.ts` now
  sets time limits too.
