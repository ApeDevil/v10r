# Documentation

Velociraptor documentation organized into three layers: project foundation, stack decisions, and implementation blueprints. Start with foundation to understand the vision, move to stack to see what we use, then reference blueprint for how to build. Navigation rule: every directory has a README.md hub — drill down through them to find the right file.

## Cross-Cutting Maps

Three maps sit above the three layers. Start here for the whole-system view.

| File | Purpose |
|------|---------|
| **[system-abstraction.md](./system-abstraction.md)** | How the system runs — 7-layer runtime hierarchy, request flow, the 14-stage hooks pipeline |
| **[codebase-organization.md](./codebase-organization.md)** | Where code lives — the adapter/domain split, canonical homes, and the constraints behind non-obvious placements |
| **[naming.md](./naming.md)** | What things are called — the canonical term for each concept, the words that are already spoken for, and what may not be renamed |

## Directory Structure

| Directory | Purpose | Key Files |
|-----------|---------|-----------|
| **[pattern-library/](./pattern-library/)** | The product: one generated page per pattern record (never hand-edit; `bun run patterns:build`) | • Catalog at `/docs/pattern-library`, per-pattern pages at `/docs/pattern-library/<id>`<br>• Generated from `pattern-library/registry.json` |
| **[foundation/](./foundation/)** | Core project vision, principles, and architecture | • [PRD.md](./foundation/PRD.md) - project concept and goals<br>• [principles.md](./foundation/principles.md) - decision constraints that drive stack choices<br>• [architecture.md](./foundation/architecture.md) - framework-agnostic architecture principles<br>• [self-expressive-project.md](./foundation/self-expressive-project.md) - the codebase and database explain the system; docs explain the why<br>• [explosive-discovery.md](./foundation/explosive-discovery.md) - capability nested by meaning, on a page and across a journey |
| **[stack/](./stack/)** | Technology decisions and vendor choices | • [core/](./stack/core/) - runtime, framework, database<br>• [auth/](./stack/auth/) - authentication<br>• [ui/](./stack/ui/) - styling, components<br>• [capabilities/](./stack/capabilities/) - API, AI/LLM, SEO, notifications, GDPR<br>• [vendors.md](./stack/vendors.md) - provider matrix and cost analysis |
| **[blueprint/](./blueprint/)** | Implementation designs and feature specifications | See [Blueprint Areas](#blueprint-areas) below — every subdirectory, one hop away |
| **[guides/](./guides/)** | Practical how-to guides for common tasks | • [emojis.md](./guides/emojis.md) - emoji usage conventions |

## Blueprint Areas

Every `blueprint/` subdirectory, one line each. Flat blueprint files (api.md, auth.md, blog.md, deployment.md, error-handling.md, forms.md, i18n.md, middleware.md, pages.md, pwa.md, state.md, …) are indexed in [blueprint/README.md](./blueprint/README.md).

| Directory | Topics |
|-----------|--------|
| [3d/](./blueprint/3d/) | Threlte integration, copy-paste quick-reference templates |
| [abuse/](./blueprint/abuse/) | ALTCHA captcha, honeypot, rate limits, AI token budget |
| [admin/](./blueprint/admin/) | Cross-device debug pairing (QR flow, HMAC cookie) |
| [ai/](./blueprint/ai/) | AI assistant, grounded retrieval (kernel + corpus map), provider routing, TOON format |
| [analytics/](./blueprint/analytics/) | Two-lane model (anonymous vs authenticated), consent gating, LIA + DPIA screening, client telemetry, rollups |
| [app-shell/](./blueprint/app-shell/) | Layout, sidebar, navigation, toasts, session lifecycle, settings |
| [architecture-engineering/](./blueprint/architecture-engineering/) | Architecture Engineering + Architecture Studio: decision catalogue, deterministic engine, architecture model, engineering checks, comparison — plan, research, progress |
| [architecture/](./blueprint/architecture/) | Multi-client core (hexagonal), background jobs, workers (Web Worker + claim-based queue worker), native-client seam |
| [code-garden/](./blueprint/code-garden/) | Code Garden research: which codebase evolution techniques (navigation, context, locality, hotspots, pruning, property and mutation testing, structural refactoring) earn their cost here |
| [data/](./blueprint/data/) | Drizzle schema workflow, Neon dev-branch refresh from prod |
| [db/](./blueprint/db/) | Relational + graph database patterns, polyglot freshness |
| [design/](./blueprint/design/) | Design tokens, tonal elevation, styling techniques, component layer system, Explosive Discovery (nested-depth review heuristic) |
| [desk/](./blueprint/desk/) | Dock workspace, focus architecture, mobile chrome, Explorer, spreadsheet and record panels |
| [dynamic-attributes/](./blueprint/dynamic-attributes/) | Self-describing records: user-defined typed attributes, fail-closed codec, merge by attribute id, research report and plan |
| [notifications/](./blueprint/notifications/) | External channel delivery — routing, Telegram/Discord/email, settings, schema |
| [ontology-atlas/](./blueprint/ontology-atlas/) | The Ontology Atlas at `/ontology`: five perspectives of one ontology, the design as built and the research behind it |
| [open-source/](./blueprint/open-source/) | Running a public project: publishing a private repository safely, choosing licences for hardware, firmware, software and docs; what a maintainer answers, proposal goals, agent safety, files to copy |
| [pim/](./blueprint/pim/) | Product data office workflows: supplier Excel exports onto a target schema through an AI-proposed, code-run transform recipe, plus a step-by-step tutorial |
| [quick-search/](./blueprint/quick-search/) | Two-lane search, command palette, blog FTS |
| [security/](./blueprint/security/) | Control topology, the two admin planes, threat model, static-scan gate tests |
| [testing/](./blueprint/testing/) | Vitest + Claude Chrome extension testing infrastructure |
| [velocity/](./blueprint/velocity/) | Removing latency: optimistic mutation, preloading, virtualization, cache tiers + SWR + singleflight, deferred tails, bundle quarantine, resilience and deadlines, latency tracing, query budgets, scenario harness, region locality |

## Stack Areas

Every `stack/` subdirectory, one line each. The per-technology file map lives in [stack/README.md](./stack/README.md).

| Directory | Topics |
|-----------|--------|
| [core/](./stack/core/) | Bun, Svelte 5, SvelteKit, Podman |
| [ui/](./stack/ui/) | UnoCSS, Bits UI, images |
| [data/](./stack/data/) | PostgreSQL (Neon), Neo4j, Drizzle, R2, Redis |
| [auth/](./stack/auth/) | Better Auth |
| [forms/](./stack/forms/) | Valibot, Superforms |
| [quality/](./stack/quality/) | Biome, performance measurement (field vs lab, targets vs ratchets) |
| [i18n/](./stack/i18n/) | Paraglide JS |
| [ops/](./stack/ops/) | Deployment, dev CLI, logging, caching |
| [ai/](./stack/ai/) | Vercel AI SDK |
| [notifications/](./stack/notifications/) | Resend email, Telegram, Discord |
| [capabilities/](./stack/capabilities/) | 3D web, API, GDPR, PWA, SEO, viz |
| [vendors.md](./stack/vendors.md) | Provider pricing, free tiers, compliance matrix |

---

The complete pattern-to-code map lives in the root [README's Pattern Index](../README.md#pattern-index); its in-app form is the [pattern-library/](./pattern-library/) docs section — the catalog at `/docs/pattern-library`, one page per pattern at `/docs/pattern-library/<id>`. Both are generated from `pattern-library/registry.json`.
