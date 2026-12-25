# A public form without somebody else's service: adoption guide

For `proof-of-work-captcha`, `honeypot`, `rate-limiting` and `bot-decision-audit`. Package: `altcha-lib` 2. The widget and `altcha-lib/frameworks/sveltekit` are not needed.

**Core files**

| File | Take |
|---|---|
| `src/lib/server/abuse/altcha.ts` | What the library leaves to you: difficulty, expiry, one use. Its claim is made after the check |
| `src/lib/server/abuse/honeypot.ts` | The two questions; not where the time comes from, see 3 |
| `src/lib/server/http/rate-limit.ts` | The rule for a failing store: count here instead. For a slow one see 5 |
| `src/lib/server/abuse/ip-bucket.ts` | One key per IPv6 /64. The card names only its test |

**Without the widget**

```ts
import { createChallenge, solveChallenge, verifySolution } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';          // on the server
// in the browser: 'altcha-lib/algorithms/web/pbkdf2'; it works in Node too
const challenge = await createChallenge({ algorithm: 'PBKDF2/SHA-256', cost, deriveKey, keyPrefix, hmacSignatureSecret, expiresAt, data });
const solution = await solveChallenge({ challenge, deriveKey });
const { verified } = await verifySolution({ challenge, solution, deriveKey, hmacSignatureSecret });
```

**Must hold**

1. Order: count the attempt, then the trap and the message, then the solution, then the time, and claim the solution **last**. So a refusal for another reason does not use it up.
2. `verified` alone is not enough in 2.0: check yourself that the challenge has a prefix, that the derived key starts with it, and that it has an expiry. Later versions check the prefix; keep yours.
3. v10r takes the time of the start from a field the visitor can change. Put it into the challenge's signed `data` instead: then it cannot be forged and cannot be taken from another start. The library compares `expiresAt` in
   whole seconds; keep the exact end in `data` if it matters.
4. Claim by one atomic step in the store **and** in this process. The claim must live longer than the solution.
5. Every store call gets a time limit of a few hundred milliseconds. Failed and silent are the same case: this server's own count and claims decide. Keep those going also while the store works, otherwise they start at zero when it fails.
   v10r lets a request pass when its store is slow.
6. With a prefix alone the number of tries is luck and has no upper end. Pass `counter`, a random number from a range you choose, and `hmacKeySignatureSecret` (to `createChallenge` and `verifySolution`): the
   tries then stay inside the range, and checking costs no key derivation. Measure `solve`; slower devices take longer.
7. One line of JSON per refusal: event, layer, status. In v10r only the sign-in gate writes it; call it at every refusal. Neither the message nor the library's error text belongs in it.
8. Everything in `fields` and `solution` comes from outside: a solution that is not JSON, or JSON of another shape, is refused, never an exception.

Added after the retry: start from `cost` 10,000 and 500 to 750 tries, about a second in Node on the machine of these trials. WebCrypto needs HTTPS or localhost. A store that only counts does not say when it starts again:
`retryAfter` is then at most the whole window. Decide what a visitor is told when `deliver` fails; the solution is used up by then.

Only for v10r: `BOT_DETECTION_MODE`, Redis, the limit per email address.
