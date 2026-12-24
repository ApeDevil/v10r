# Architecture Engineering

Choosing where work runs, how parts communicate, where data lives and how a system deploys —
from requirements and evidence, not technology preference. Architecture Engineering decides
which approach fits; the [Pattern Library](../../pattern-library/) says how to build it;
**Studio**, whose first area this is, lets a developer explore, design, check and
compare an architecture. Overview page: `/studio/architecture`.

| File | Main Topics |
|------|-------------|
| [how-it-works.md](./how-it-works.md) | The five domains, decision records and rule evaluation (why ordered rules, not scores), evidence kinds and labs, the architecture model, static checks, comparison and variants, the Studio modes, MCP tools, limits |
| [plan.md](./plan.md) | The plan and progress record: inventory, gaps, reused components, data contracts (decision record, engine, architecture model, checks, comparison, persistence), registry changes, navigation, phases, risks |
| [reference-architectures.md](./reference-architectures.md) | Scale-Appropriate Architecture (SAA-02): six reference architectures as models, scaling strategies, capacity transitions with criteria and reverse paths, evidence kinds, pricing at equal sessions through the CED engine, degradation order, sensitivity, gaps; read by the [Scale-Appropriate Architecture](../../foundation/scale-appropriate-architecture.md) model |
| [removable-layers.md](./removable-layers.md) | Pass-through modules in the import graph (EE-18, #403): which earn their place, the ranking, one layer removed in an isolated copy and compared |
| [research.md](./research.md) | What v10r already had and the names already spoken for; ADR/MADR, C4, fitness functions, DDD/hexagonal, cloud decision frameworks, architecture-as-code, Wasm/Worker measurements, MonolithFirst |
