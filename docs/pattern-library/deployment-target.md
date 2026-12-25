---
title: "Deployment target"
description: "Covers the deployment setup — Vercel Node.js serverless is the one wired target (adapter-vercel hardcoded); a Bun container target (Koyeb) is a planned…"
category: "Architecture & Request Pipeline"
---

# Deployment target

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** implemented (health: 1 stale) · **Risk:** medium — deployment configuration spans external hosting targets (Vercel, Koyeb)

Covers the deployment setup — Vercel Node.js serverless is the one wired target (adapter-vercel hardcoded); a Bun container target (Koyeb) is a planned portability goal the job system and env parity already accommodate.

**When to use:** Reach for it when configuring or switching the deployment adapter/target for the app.

**Capabilities:** deployment configuration · adapter selection

[Explore its composition, dependencies, evidence and adoption plan](/ontology/deployment-target)

## Docs

- [docs/blueprint/deployment.md](/docs/blueprint/deployment) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/deployment.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/deployment.md))
- [docs/stack/ops/deployment.md](/docs/stack/deployment) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/ops/deployment.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/ops/deployment.md))

## Code

- `vite.config.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/vite.config.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/vite.config.ts))
- `vercel.json` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/vercel.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/vercel.json))
- `scripts/cost/infrastructure-footprint/README.md` — Which capability needs which service, on one local build ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/cost/infrastructure-footprint/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/cost/infrastructure-footprint/README.md))
- `scripts/cost/infrastructure-footprint/APPLICATIONS.md` — The least services for four kinds of application, and what still works in an outage ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/cost/infrastructure-footprint/APPLICATIONS.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/cost/infrastructure-footprint/APPLICATIONS.md))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/deployment-target.gate.test.ts` (2 selected test groups) — stale · claims: adapter-vercel is configured for one Node runtime, one region and a default duration; no route overrides runtime or region, or runs longer than 90 s. vercel.json schedules exactly the daily sweep and one daily cron per standalone job, each answered by an existing route. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/deployment-target.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/deployment-target.gate.test.ts))

---

_Machine-readable record: `deployment-target` in `pattern-library/registry.json`._
