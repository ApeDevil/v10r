# Several model providers, one answer: adoption guide

No package. Read `src/lib/server/ai/_shared/streaming-turn.ts` (when to move on) and `src/lib/server/resilience/breaker.ts` (the pause and its memory; the card does not
name it). Leave out connections, preferences, quotas and the AI SDK's message frames.

For each provider that supports the need, in order:

1. Paused: skip. Paused until = the later of the shared store and your own memory. Write memory first; a store that fails or hangs must not matter, so
   wait for it only briefly.
2. One `fetch`, `stream: true`, with a signal joined from the reader's and your own. No retries, `redirect: 'error'`.
3. 429: pause until `Retry-After`, which is seconds or a date; without a usable value one minute. v10r itself does not read the header and always pauses a minute.
   Nothing else pauses.
4. Hold everything back until the first text. Until then a bad status, an error event, a break, an empty answer or the end of `firstTextMs` means: close this
   request, next provider. v10r stops at a 401 and at unknown errors instead; decide which you want.
5. At the first text stop the clock and stay with this provider. A failure from here ends the answer with `complete: false`.
6. Reader stopped: close the request, end, ask nobody.

Reading the stream: decode with `TextDecoderStream`, split at line ends, keep the unfinished rest. An `error` can come inside a stream with status 200.
The answer is complete when a `finish_reason` or `[DONE]` came; a connection that just closes is not proof.

```ts
const giveUp = new AbortController();
const timer = setTimeout(() => giveUp.abort(), firstTextMs);
const signal = AbortSignal.any([giveUp.signal, ...(reader ? [reader] : [])]);
// finally: clearTimeout(timer); giveUp.abort();   closes the request on every way out
```

`giveUp.abort()` after a finished answer does no harm. When nobody could answer, throw your own error with a kind and the earliest time a pause ends. A provider's text
belongs neither in it nor in `cause`: it can name accounts and keys.

**Added from the retest, not tested again**

- Choose four limits: first text, silence after text, waiting for the shared store (once per answer, half a second did), default pause.
- `Date.parse('-5')` is a date in Node: check the shape of `Retry-After` before parsing it.
- Decide whether `finish_reason: length` or `content_filter` counts as complete.
