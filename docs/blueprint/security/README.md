# Security

How authority is established in v10r, where the controls live, and what stops
them from silently regressing.

| File | Topics |
|------|--------|
| [topology.md](topology.md) | Where every security control lives · the two admin planes and why only one exists now · the `/api/auth/*` blind spot · guard families |
| [threat-model.md](threat-model.md) | Assets and adversaries · trust boundaries · what is deliberately accepted · what is deliberately not built |
| [key-ring.md](key-ring.md) | Credentials at rest under a key ring · envelopes that name their key · rotation without losing a secret · the re-seal sweep |
| [gate-tests.md](gate-tests.md) | The static-scan-as-gate pattern · each gate and what it prevents · honest limits · how to add one |
| [cross-device-sign-in.md](cross-device-sign-in.md) | Phone passkey (hybrid) and desktop-approved QR session transfer · RFC 10027 threat assessment · evidence · two-device test procedure · adoption prerequisites |
| [account-setup.md](account-setup.md) | Passkey, recovery codes and one channel as a small game · progress read from the account · the test message · what Discord needs |
| [account-recovery.md](account-recovery.md) | Recovery codes, linked providers, which proof a change of the ways in needs · what a stolen session, code or inbox can do |

## The one-paragraph version

Admin authority is the `ADMIN_USER_ID` environment list and nothing else — no
database column confers it, which is why the Better Auth `admin()` plugin is not
enabled. Session authority is a Better Auth cookie, checked in `sessionPopulate`
against a Redis revocation epoch so that revoking or banning bites immediately
rather than after the 5-minute cookie cache; when Redis cannot answer, the session
row decides, and a session neither store confirms counts as signed out. Endpoint authority is per-route:
SvelteKit cannot gate a `+server.ts` by folder position, so every endpoint calls
a `guardApi*` itself and a gate test asserts that each one either does, or is
allowlisted with a written reason.
