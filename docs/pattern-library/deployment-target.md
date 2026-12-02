---
title: "Deployment target"
description: "Covers the deployment setup — Vercel Node.js serverless is the one wired target (adapter-vercel hardcoded); a Bun container target (Koyeb) is a planned…"
category: "Architecture & Request Pipeline"
---

# Deployment target

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** implemented · **Risk:** medium — deployment configuration spans external hosting targets (Vercel, Koyeb)

Covers the deployment setup — Vercel Node.js serverless is the one wired target (adapter-vercel hardcoded); a Bun container target (Koyeb) is a planned portability goal the job system and env parity already accommodate.

**When to use:** Reach for it when configuring or switching the deployment adapter/target for the app.

**Capabilities:** deployment configuration · adapter selection

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=deployment-target)

## Docs

- [docs/blueprint/deployment.md](/docs/blueprint/deployment) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/deployment.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/deployment.md))
- [docs/stack/ops/deployment.md](/docs/stack/deployment) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/ops/deployment.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/ops/deployment.md))

## Code

- `vite.config.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/vite.config.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/vite.config.ts))
- `vercel.json` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/vercel.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/vercel.json))

---

_Machine-readable record: `deployment-target` in `pattern-library/registry.json`._
