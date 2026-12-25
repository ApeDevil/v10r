# Ask again before a dangerous action: adoption guide

For `step-up-verification`. The record is only the gate that asks "was a second factor shown here lately?". In v10r the factor itself, meaning enrolment, the check of a code, backup codes and
their storage, comes from the package `better-auth` (plugin `twoFactor`). Without it you write that part, with `node:crypto`. `email-delivery` and `passwordless-auth`, which the card needs, are not needed for this.

**Core file:** `src/lib/server/auth/step-up.ts`: a proof per session with an end, in the shared store and in this process.

**The proof**

1. It names the session **and the factor**. A proof for a factor that was removed must not open anything after a new one is set up.
2. Look in the store and in this process. A store that fails counts as "no proof there", and so does one that does not answer: v10r only catches errors, so add a time limit of a few hundred milliseconds to every call.
3. Write the proof here first, then to the store. When the store is down, another server asks again; that is the safe direction.
4. Sign-out has to end it on every server, and other servers have their own copy. Deleting the store's entry does not reach those. Write a mark "this session ended" that lives as long as a proof, and look for it first.
5. An account without a factor gets its own answer. v10r lets it **pass**; do not copy `requireStepUp` as it is. Nor the way through for development without a store.

**The factor**

6. A code works once. Keep the last accepted time step per account and accept only later ones ([RFC 6238](https://www.rfc-editor.org/rfc/rfc6238), section 5.2). This holds for the code that confirms the enrolment as well.
7. Check, count and mark as used inside one transaction that locks the account's row (`select … for update`), otherwise two servers accept the same code. A backup code is used up by deleting it.
8. Count wrong codes per account, in the database, not per session or address: six digits are few. Commit the count also when the code is wrong; an exception would roll it back.
   Decide "locked" before you look at the code.
9. Seal the secret (AES-256-GCM, bound to the account) and keep only a keyed digest of each backup code. A plain hash is enough only if the code itself is long and random. Accept backup codes without regard to case and dashes.
10. Setting up a factor must never replace a confirmed one; let the database decide it in the same statement.

Added after the retry: the mark for an ended session refuses every later proof of that session too. That is right when each sign-in gets a new session id; otherwise put a number into the proof that sign-out raises.

Only for v10r: the hooks into `better-auth`, `STEP_UP_REQUIRED_PATHS`, the dialog, the second kind of proof for a fresh sign-in.
