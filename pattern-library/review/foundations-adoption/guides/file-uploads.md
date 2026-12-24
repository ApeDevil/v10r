# File uploads: adoption guide

Read `blank-project.md` first.

**Flow**: (1) check the signed-in user, type and size; (2) make the key, sign an address that covers type and length, and sign a ticket;
(3) the client sends the bytes straight to the store; (4) confirm: verify the ticket, read back what the store holds, record it once.

**Core files**

| File | Take |
|---|---|
| `src/lib/server/store/blog/mutations.ts` | Issuance, ticket claims, confirm |
| `src/lib/server/security/ticket.ts`, `subkey.ts` | The signed ticket. Needs one secret in the environment (v10r derives one key per purpose from it) |
| `src/routes/api/blog/assets/+server.ts`, `confirm/+server.ts` | The two endpoints |
| `src/lib/server/store/config.ts`, `src/lib/server/blog/schemas.ts` | Limits and input schemas |

**Must hold**

1. The ticket binds user, key, type, size limit and expiry, under a key used for nothing else. It outlives the address (15 against 5 minutes), so a slow upload can still be confirmed.
2. The key is random; its extension comes from the type. The caller's file name never reaches it.
3. Types are an allowlist. `image/svg+xml` and `text/html` are not images here. Size is an integer above 0 and at most the limit.
4. Confirm compares the stored type and size with the ticket, not with the request. A mismatch deletes the object and answers 413 or 415.
5. Nothing is listed before confirm. A second confirm records nothing new (409), also when both arrive together: a unique key decides, not a read first.
6. Another user, another key, a changed or missing ticket: refused.
7. The file is served with its recorded type and `X-Content-Type-Options: nosniff`.

The type is the client's claim, signed; nobody looked at the bytes. The address stays usable until it expires, also after confirm: let the
store refuse a second write to a key. Objects never confirmed stay until a cleanup job removes them.

**Client**: `PUT` with the `Content-Type` that was signed. The browser sets the length.

**Without a real store**: hide put, head, delete and address signing behind one interface. A store inside the app needs `BODY_SIZE_LIMIT`
above the file limit with `adapter-node` (default 512 KB), set before the server starts; let the route enforce its own limit while reading.

**Ignore** the File Upload section of `docs/blueprint/forms.md` (another way: through the server) and the limits under Safety guards in
`docs/stack/data/r2.md` (the showcase's).

**Added from the retest, not tested again**

- With `adapter-node`, `process.env.BODY_SIZE_LIMIT ??= '6M'` in `src/instrumentation.server.ts` runs early enough. Read an oversize body to its end and drop it, or the client sees a reset connection instead of 413.
- v10r's allowlist also holds SVG, GIF and GLB: cut it down to what the need names.
- Decide who may read a stored file and through which address; the card and its docs leave it open.
- Decide what the client sees when the store refuses the bytes: the file is not confirmed and the page says so.
