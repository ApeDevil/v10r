# Neo4j over HTTP: adoption guide

No package. Read `index.ts`, `errors.ts` and `config.ts` in `src/lib/server/graph`; the rest of the folder is v10r's own graph.
Skip the `getSession()` examples in `docs/blueprint/db/graph.md`: this pattern has no session.

`POST {https host}/db/{database}/query/v2`, Basic sign-in, JSON both ways:

```ts
body: JSON.stringify({ statement, parameters, maxExecutionTime: Math.max(1, Math.ceil(timeoutMs / 1000)) }),
redirect: 'manual',
signal: AbortSignal.timeout(timeoutMs),
// answer: { data: { fields: ['name'], values: [['Ann']] } } or { errors: [{ code, message }] }
```

1. `maxExecutionTime` is in whole seconds, at least 1: 0 means no limit. Without it a statement runs on after the client gave up. It needs a server that
   knows the field (checked by v10r on 2026.10.2); an older one answers `Neo.ClientError.Request.Invalid`.
2. The status is usually 202, also when the statement failed. Always look for `errors` in the body, whatever the status.
3. Never send twice: no retry, no redirect followed.
4. Did it take effect? Refused with a `Neo.…` code below 500: no. A lost or half answer, a time-out, a status from 500, an unreadable success: unknown.
5. Read the body inside the same `try` as `fetch`: it can stop half-way.
6. Codes: `Neo.ClientError.Security.` authentication, `.Statement.` syntax, `.Schema.ConstraintValidationFailed` constraint,
   `.Transaction.TransactionTimedOut` timeout, `Neo.TransientError.` unavailable.
7. Error texts are your own words plus the code. The server's text and a gateway's page can quote the statement and its values.
8. `values` that are no list of rows are `malformed`, never an empty result.
9. Encode the sign-in as UTF-8 (`Buffer.from(text, 'utf8')`). v10r's `btoa` throws on a password beyond Latin-1.
10. `neo4j+s://`, `neo4j://` and `bolt+s://` become `https://`; leave `http://localhost` alone and drop a trailing slash.

**Added from the retest, not tested again**

- v10r's own code differs from this guide in points 3, 4 and 7: it follows redirects, calls an unreadable success "known", and passes on server text.
- Point 4 has an exception, from the workers' knowledge and not checked: `CALL { … } IN TRANSACTIONS` commits in parts before it fails.
- Point 8: an accepted answer without any `data` is an empty result in v10r; one worker made it `malformed`. Which one a server sends for
  a write without `RETURN` was not checked.
- A refused connection or an unknown host proves that nothing was sent; `fetch` hides the reason in `error.cause.code`.
