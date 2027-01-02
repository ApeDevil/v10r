---
description: "Which cryptographic algorithms v10r uses, who decides about each, and how one is replaced."
---

# Replaceable Cryptography

Every algorithm ends one day: it is broken, forbidden or overtaken. Replacing it is easy when you
know where it is used, who decides about it and what the values it made say about themselves. It is
an emergency when you have to find that out first.

This page answers the question [Replace](../../foundation/secure-by-design.md#6-replace-how-are-the-key-the-algorithm-and-the-access-changed-or-withdrawn)
of Secure by Design for algorithms.

The answers are data, in
[`algorithm-inventory.ts`](../../../src/lib/server/cryptography/algorithm-inventory.ts). Each use
of an algorithm has its purpose, its places in the code, who chose it, its status, what the values
it makes name, the way out and who has to move first.

## When an algorithm has to go

1. Search the list for its name. Each hit is one use with its places.
2. Read `waitsFor`. `null` means v10r can act today. Otherwise it names who has to move first.
3. Read `wayOut`. It says what happens to values that already exist.
4. Change the code, then the entry. The gate fails until both agree.

## Three rules

### 1. Never implement an algorithm

Choose a maintained library, connect it and check the connection. In v10r the algorithms come from
Node's OpenSSL, the browser's Web Crypto, the libraries behind Better Auth, `web-push` and
`altcha-lib`. The simulated devices and their updates use Rust crates, with audit lists of their own
([devices](./device-link.md), [updates](./signed-updates.md)). The two hand-written checksums (FNV-1a and CRC-32) protect nothing and are marked
`not-security`.

Say whether a library was audited by someone independent. The `noble` libraries behind Better Auth's
encryption were: the [hashes in 2022](https://github.com/paulmillr/noble-hashes#security) and the
[ciphers in 2024](https://github.com/paulmillr/noble-ciphers#security), both in versions older than the
installed ones. `jose`, `@simplewebauthn/server`, `web-push` and `altcha-lib` name no audit in the
documentation they ship. v10r has audited none itself.

### 2. Every stored or sent value names its algorithm or key

A value that says how it was made can live beside its successor. One that does not forces you to
change everything in one moment, or to guess.

A digest that is only compared needs no name when its values expire soon: the old ones run out. A
value that has to be opened again always needs one.

**Where v10r falls short.** Better Auth encrypts the token signing key, authenticator app seeds,
backup codes and sign-in provider tokens under one secret, and these values name no key. The library
can write a version into each value when it is given a list of secrets; v10r does not use that yet.

### 3. No silent fallback

A weaker algorithm is declared or refused. Accepting one quietly "for compatibility" means that an
attacker chooses it, not you. A list of accepted algorithms is part of the code, and a value
outside it is an error.

**Where the rule meets its limit.** A browser without hybrid key exchange still connects to the site
with X25519 alone. The host decides that, so the list declares it.

## Worked example: the encryption key ring

The [key ring](../security/key-ring.md) keeps the credentials of AI providers and name registries.
It follows all three rules:

| Rule | In the key ring |
|---|---|
| Never implement | AES-256-GCM comes from Web Crypto. v10r decides the key, the nonce and what is bound to the record |
| Name the key | `v3:<kid>:nonce:ciphertext`. `v3` stands for the algorithm and the format, `kid` for the key |
| No silent fallback | An unknown key or damaged envelope is `undecryptable`. Older formats still open, count as stale and are written down as such |

Replacing the **key** needs no code: the new key seals, the old one only opens, and a daily job moves
every envelope. Replacing the **algorithm** uses the same path: a `v4` format with the new algorithm,
`v3` still opens, the job moves every envelope, and then the code for `v3` is deleted.

## Today's choices

As of 2 January 2027. "Ends" follows the schedule NIST published on 30 December 2026
([NIST](https://csrc.nist.gov/News/2026/accelerating-cryptographic-algorithm-transition),
[per algorithm](https://postquantum.com/pqc-migration-timelines/nist-cryptographic-transition-timeline/)).
It binds US federal systems. v10r uses it to plan, and the dates can still change.

| Purpose | Today | Ends | Chosen by |
|---|---|---|---|
| Key exchange, browser to site | X25519MLKEM768, stated by [the host](https://vercel.com/blog/vercels-response-to-the-nsa-guidance-on-post-quantum-cryptography); X25519 for older browsers | X25519 alone: not allowed in NIST's schedule | Provider |
| Key exchange, server to PostgreSQL and Redis | X25519MLKEM768, stated by [Neon](https://neon.com/blog/post-quantum-tls-for-postgres) and [Upstash](https://upstash.com/blog/post-quantum-tls-is-live-on-every-upstash-product) | As above | Provider |
| Key exchange, other services | Unknown | — | Provider |
| Key exchange and messages of the [simulated devices](./device-link.md) | X25519 with ML-KEM-768, ChaCha20-Poly1305 | No date for the pair | v10r |
| Signatures of the [simulated firmware update](./signed-updates.md) | ML-DSA-65 with ECDSA on P-384, both required | No date for the pair | v10r |
| Key agreement, messages and signature on the crossings showcase | X25519, AES-256-GCM and P-384, as browsers offer them; nothing outside the page depends on them | X25519 alone: as above | v10r |
| Certificates | Classical signature, kind not recorded | P-256 after 2027, P-384 and RSA after 2032 | Provider |
| Access tokens for MCP applications | ES512; EdDSA with Ed25519 is still accepted for tokens from before the change | ES512 after 2032 | v10r |
| Identity token the site shows its separate Rust service | RS256 | After 2032 | Provider |
| Identity tokens of sign-in providers | RS256, ES256 or EdDSA | By algorithm, as above | Provider |
| Passkeys | EdDSA, ES256 or RS256, whichever the device offers | By algorithm, as above | Web standard |
| Authenticator app codes | HMAC-SHA-1 | After 2030 | Web standard |
| Web push | ECDH on P-256 with AES-128-GCM; ES256 for the sender | New use after 2027 | Web standard |
| Stored provider credentials | AES-256-GCM | No date | v10r |
| Stored sign-in secrets | XChaCha20-Poly1305 | No date; not a NIST algorithm | Library |
| Internal signatures and derived keys | HMAC-SHA-256 | No date | v10r |
| Captcha | PBKDF2 with SHA-256 | No date | v10r |
| Fingerprints and digests | SHA-256 | No date | v10r |
| Release signature of the local MCP package | Ed25519 through OpenSSH | New use after 2027 | v10r |

Nothing here was measured on the live connections, so none of them may be called more than "stated by
the provider".

**What is urgent.** Key exchange comes first: traffic recorded today can be read once a quantum
computer exists. A signature has to hold only until it is checked, so tokens, passkeys and
certificates can wait for their successor, but not past the day such a computer exists.

## What waits for others

| What | Who has to move | State on 2 January 2027 |
|---|---|---|
| Certificates | Certificate authorities and browsers | Let's Encrypt [aims](https://letsencrypt.org/2026/12/03/crypto-algorithms) at general availability of its post-quantum certificates in early February 2027, without committing to it. Chrome's [roadmap](https://www.chromium.org/Home/chromium-security/post-quantum-auth-roadmap/) has stages and no dates. The host then has to adopt them |
| Passkeys | WebAuthn, browsers, security keys, the server library | The use of ML-DSA is an [individual draft](https://datatracker.ietf.org/doc/draft-vitap-ml-dsa-webauthn/), not a standard. In Firefox the work is [assigned and not finished](https://bugzilla.mozilla.org/show_bug.cgi?id=2064183) |
| Identity token for the Rust service | The host, and the service's token library | The host [announced](../architecture/external-service.md) a move from RS256 to ML-DSA without a date. The library cannot check ML-DSA yet |
| Web push | The IETF, push services, browsers, the library | A [first draft](https://datatracker.ietf.org/doc/draft-thomson-webpush-hpke/) would replace the encryption with one that includes ML-KEM. It does not cover how the sender proves itself |

v10r builds none of these ahead of the standard. The release signature of the local MCP package is
closer: OpenSSH [enables a post-quantum signature](https://helpnetsecurity.com/2026/10/07/openssh-10-6-released)
since 10.6, and what is missing is that the Node version of everyone who installs the package can
check it.

## The gate

`algorithm-inventory.gate.test.ts` reads the code that runs or ships and fails when

- a file names an algorithm and the list does not have that file for it,
- a cryptographic call names something the gate does not know,
- a listed file or folder no longer exists, or no longer uses an algorithm v10r chose itself,
- the access token entry and the accepted signing algorithms disagree.

A showcase page or a [crossing](./crossings.md) that only describes an algorithm needs it on the list,
without its own place. This is
how two pages were found that promised Argon2 for passwords v10r does not have.

**To add a use,** extend an entry with the file, or write a new entry when purpose, owner or way out
differ. An algorithm the gate cannot spell also needs a line in `algorithm-mentions.ts`.

**What it cannot show:**

- What a library or provider picks by itself. Those entries were read from the installed version and
  the provider's statement, and an update can change them without a failing test.
- That an algorithm is used correctly, or strongly enough.
- An algorithm whose name is put together at run time.
- Development scripts under `scripts/` and test modules inside Rust files, which it does not read.
