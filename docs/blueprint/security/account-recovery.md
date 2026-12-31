---
description: "Recovery codes, linked providers and what an attacker with a stolen session, code or inbox can do."
draft: true
---

# Account recovery

Getting back into an account without email. Email sign-in works for every account with a real address, but the free mail
allowance is small, so it is the fallback and not the plan.

## Ways in

| Way in | Counts as | Notes |
|---|---|---|
| Passkey | way in | |
| Linked Google, GitHub, Discord or Telegram | way in | linked only from inside the account; another email address is allowed |
| Recovery code | one spare way in | ten codes, each used once |
| Email code or link | fallback | never counted, never enough to change the other ways in; an account opened through Telegram or Discord may have none |

The last passkey or provider cannot be removed (`ways-in.ts`, decided under a lock on the user row).
A person with fewer than two ways besides email is reminded on the security page and the overview.

## Recovery codes

- 100 random bits in Crockford base32, shown once. `auth.account_recovery_code` keeps only an HMAC
  under the `accountRecoveryCode` subkey, which is also the lookup key, so a code names its account.
- A used code's row is deleted. Two simultaneous uses race for one `DELETE … RETURNING`.
- Wrong, used, unknown code and banned account get one answer. Five attempts a minute per address.
- Use ends the other sessions, sends the security notice and leads to adding a passkey.
- Not the authenticator app's backup codes: those only prove the second factor of a signed-in person.
- Rotating `BETTER_AUTH_SECRET` (or `ACCOUNT_RECOVERY_CODE_SECRET`) voids every code.

## Which proof a change needs

Creating codes, adding a passkey, linking, unlinking, removing and authenticator-app changes need a
proof made on this session in the last ten minutes:

| Account has | Enough | Why |
|---|---|---|
| Authenticator app | app code, backup code or recovery code | The person asked for a second factor. Accepting a passkey alone would let a stolen, synced passkey switch it off. A recovery code counts, or losing the phone would lock the app in for good. |
| Passkey or provider, no app | sign-in with a passkey, provider or recovery code | An inbox must not turn itself into a lasting way in. |
| Only email | any sign-in on this session | Nothing stronger exists yet. |

A provider never joins an account because the addresses match. The sign-in is refused and the person
is told to link it from inside.

## What an attacker can do

| Holds | Can | Cannot |
|---|---|---|
| Stolen session, last sign-in over ten minutes ago | use the account until the session ends or is revoked | add a passkey, provider, app or codes; remove a way in; see codes |
| Stolen session within ten minutes of its sign-in | everything the owner can, so also add a way in | do it silently: every change sends a notice and is audited |
| One recovery code | sign in once, end the owner's sessions, add a passkey, replace the codes, turn the app off | do it silently; use the code twice; learn the other codes |
| The inbox, account has a passkey or provider | sign in by email, read the account, delete the notices | add or remove a way in, create codes |
| The inbox, account has only email | take the account over | nothing stops this; the reminder to add a second way in is the remedy |
| A copy of the table | nothing: digests need the key, and the codes cannot be guessed | |

## Accepted

- Someone who lost their only passkey or provider and has no codes can sign in by email but cannot
  add a passkey. That is the price of the inbox rule.
- Ending sessions does not end access granted to external applications; those are listed under
  `/account/connections`.
- A code spent on a sign-in that then fails is not given back.
- The attempt limit is per server instance while Redis is down. The size of a code does not depend on it.
