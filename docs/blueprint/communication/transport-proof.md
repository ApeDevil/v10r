---
title: "Transport Proof"
description: "Measure which key exchange a host supports, before calling a connection post-quantum."
draft: true
---

# Transport proof

A provider's statement that its service uses post-quantum key exchange is a claim. This check turns
it into dated evidence, a [transport proof](../../foundation/secure-by-design.md#crossings): `bun run crossings:measure` asks each host and writes down what it did.

## What it asks

Each host gets two connections, one after the other.

1. **Only the hybrid.** TLS 1.3, and `X25519MLKEM768` as the only key exchange on offer. A connection
   that succeeds can have used nothing else, so the host supports it.
2. **An ordinary one**, with Node's usual offer. It gives the TLS version, the key type of the
   certificate and who issued it.

Both check the certificate. A database is first asked to start TLS, the way Postgres does it. No user
name, password, token or query is ever sent.

| Result | What happened |
|---|---|
| `hybrid` | The first connection succeeded |
| `classical only` | The host refused the first one with a TLS message, and the ordinary one succeeded |
| `not reachable` | Anything else: no answer, a cut connection, an untrusted certificate, a database that refuses TLS. The reason is recorded |

A cut or silent first connection is `not reachable` even when the ordinary one works. Something on
the way may have dropped it, and that says nothing about the host.

## Run it

Run it on a machine with a direct connection to the internet, with Node 22.20 or newer:

```bash
VERCEL_PROJECT_PRODUCTION_URL=www.example.com \
CROSSINGS_TO_MEASURE="email=https://api.resend.com ai-provider=https://api.groq.com" \
podman exec -e VERCEL_PROJECT_PRODUCTION_URL -e CROSSINGS_TO_MEASURE v10r bun run crossings:measure
```

The script reads the addresses the app already uses:

| Kind of service | Variable |
|---|---|
| `website` | `VERCEL_PROJECT_PRODUCTION_URL` (host name only) |
| `relational-database` | `NEON_DATABASE_URL_PROD` |
| `graph-database` | `NEO4J_URI` |
| `key-value-store` | `UPSTASH_REDIS_REST_URL` |
| `object-storage` | `R2_ACCOUNT_ID` |
| `external-service` | `EXTERNAL_SERVICE_REMOTE_URL` |
| any other | `CROSSINGS_TO_MEASURE`, as `kind=address` pairs separated by spaces |

Name the kind, not the host: the kind is stored and the address is not. A service without an address
is listed as not measured.

The results go to `scripts/crossings/transport-proofs.json`, each with its date and the versions of Node
and OpenSSL. A new run replaces the services it measured and keeps the older, dated results of the
others. Read the file before you commit it.

It stops without a result when a proxy is set in the environment, because it would then describe the
proxy. Cloud sessions of coding agents have one, so the owner runs this check.

## What it does not show

- **Not what the deployed app negotiates.** The result covers the machine it ran on. Support by the
  host is one half. The other half is the client, and the deployed app may run another Node
  version, another library or another region.
- **Not the whole way.** The connection ends at the first machine that answers, often a provider's
  edge. What lies behind it is the provider's statement.
- **Not a proxy that hides.** A trusted one that is not in the environment looks like the host. An
  unexpected issuer of the certificate is the sign to look for.
- **Not the certificate.** Hybrid key exchange protects recorded traffic from a later quantum
  computer. Certificates are still signed with classical keys.
- **Not tomorrow.** Providers change their servers. Measure again before relying on an old date.

Tests with local servers cover a hybrid host, a classical one, one that stops at TLS 1.2, a silent one,
a cut connection, an untrusted certificate and Postgres's start of TLS
(`scripts/crossings/transport-proof.test.ts`). They show that the check reads an answer correctly, not
what any live service does.

Node cannot name the hybrid afterwards: `getEphemeralKeyInfo()` returns an empty object for it. That
is why the check offers nothing else, instead of connecting normally and looking.
