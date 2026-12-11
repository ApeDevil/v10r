# Code Garden

Research behind the Code Garden, the principle of a self-expressive codebase seen over time. The
doctrine itself is owned by
[self-expressive-project.md](../../foundation/self-expressive-project.md), and `/code-garden` is
its public page. This directory holds evidence, not doctrine.

| File | Purpose |
|------|---------|
| **[research.md](./research.md)** | Codebase Evolution Efficiency (#80): eight proposed techniques measured on this repository (semantic navigation, context efficiency, change locality, hotspots, consolidation and pruning, property-based and mutation testing, structural refactoring), each with an adopt, adapt, defer or reject verdict, a ranked shortlist and proposed follow-up goals |
| **[knip-triage.md](./knip-triage.md)** | Knip evidence triage (F6, #117): every default and deep-run finding classified as real, intentional, framework or generated, the entry corrections in `knip.config.ts`, open findings and pruning candidates |
| **[hotspot-review.md](./hotspot-review.md)** | Hotspot review (F9, #119): whether `src/hooks.server.ts` and `ai/chat-orchestrator.ts` show real maintenance friction; retain the request pipeline, simplify the orchestrator's duplicated turn mechanics, proposed follow-up goals |
