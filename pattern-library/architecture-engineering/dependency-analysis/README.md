# Removable layers

Which modules in the production import graph only pass names along, which of those earn their
place, and what happens when one whole layer of them is taken out. The measurement is a command,
so the numbers below can be read again on any commit:

```bash
bun scripts/architecture/layer-map.ts                       # boundaries, reasons, ranking
bun scripts/architecture/layer-map.ts collapse <path prefix>  # plan a removal, compare bindings
```

`collapse` changes nothing on disk unless `--write` is given and no binding changed. Run it with
`--write` only in a separate worktree.

## The question asked of a module

A module that declares nothing and only re-exports is a **pass-through module**. It costs one file
and the links into and out of it. It saves the links its importers would otherwise need. So one
count decides: links with the module (importers + sources) against links without it (each importer
to each declaring module it uses). It stays when removal saves no link, and it also stays when its
place is a decision the count cannot see:

| Kept because | What it protects |
|---|---|
| framework entry | SvelteKit reads the file by its name |
| server domain boundary | callers enter a domain through its barrel (`src/lib/architecture.gate.test.ts`, invariant 3) |
| wraps a package or generated module | one place to change a vendor import, and tree-shaking behind a dynamic import |
| loaded dynamically or named by string | the module is a chunk or a mock target |
| imported as a namespace | the importer uses the module object itself |
| folds more links than it costs | a real aggregate |

"Removable" therefore means: saves links and no rule above claims it. It does not mean "should be
deleted". A maintainer may keep a file for symmetry; the count says what that symmetry costs.

## Production import boundaries

Read at `650afef` (24 December 2026): 2,807 production modules and 8,636 links between them. Tests,
scripts and generated modules are left out. The largest crossings:

| From | To | Links |
|---|---|---|
| routes | server domains | 1,028 |
| routes | components | 797 |
| routes | shared lib | 783 |
| components | shared lib | 598 |
| server domains | shared lib | 320 |
| server domains | server db | 299 |
| routes | server db | 133 |

Twelve links run from client-side code into `src/lib/server/`, and all twelve are type-only.

## Ranking

205 modules are pass-through. 86 stay: 45 domain boundaries, 26 real aggregates, 12 loaded
dynamically or named by string, 3 around a package or generated module. 119 save links when
removed. The layers they form:

| Layer | Modules | Links saved | Importing files to edit |
|---|---|---|---|
| `components/composites/*/index.ts` | 42 | 45 | 74 |
| `components/primitives/*/index.ts` | 34 | 45 | 71 |
| `components/shell/index.ts` | 1 | 20 | 4 |
| `components/viz/**/index.ts` | 9 | 20 | 23 |
| `components/3d/**/index.ts` | 3 | 16 | 10 |
| `components/desk/**/index.ts` | 9 | 16 | 27 |
| `server/db/**` | 9 | 9 | 22 |

One is reached by nobody: `components/desk/panels/record/index.ts`. The first two rows are one
layer: an `index.ts` per component, read almost only by the layer barrel above it. The layer barrel
already names some components without it (`Dialog`, `Tabs`, `Checkbox`).

Links saved for `shell`, `3d` and `viz` include links to components that no importer takes through
the barrel, so those rows overstate the coupling that is in use.

## The layer taken out, in an isolated copy

Two worktrees of `650afef`, each with its own `bun install`. In one, `collapse … --write` removed
the per-component `index.ts` layer of `primitives` and `composites`. Nothing else differed.

| Measure | With the layer | Without | Change |
|---|---|---|---|
| Production modules | 2,807 | 2,731 | −76 |
| Links between them | 8,636 | 8,546 | −90 |
| Modules behind one import of `#lib/components/index.ts` | 262 | 190 | −27 % |
| Client build, modules transformed | 11,686 | 11,610 | −76 |
| Lines in the diff | | | +188 / −412 |

Behavior, compared three ways:

- **Bindings.** Every import and export in the 3,768 scanned files resolves to the same declaration
  (`changedBindings`: 0).
- **Checks.** `bun run check` passes. The full test run passes 9,693 of 9,694; the one
  failure is the generated excerpt snapshot that mirrors edited files, and it passes after
  `bun run mcp:excerpts:build`.
- **Production output.** 989 of 991 client files are identical once content hashes are ignored. The
  other two carry the same modules in another order: the route table, and the page
  `/showcases/forms/auth`. Client JavaScript grows by 2 bytes in 9,289,040. Of 5,794 prerendered
  files, 5,791 are identical; the other three are that page in three languages, with the same
  files listed in another order. Two scoped stylesheets (`RadialGlow`, `WaveDivider`) swap places
  there.

The result that matters is the development one. The bundler already drops the layer from the
shipped code, so a reader of the site gains nothing. The dev server does not: Vite's
[performance guide](https://vite.dev/guide/performance) advises against barrel files because every
file behind one has to be fetched and transformed. Load time in the dev server was not measured.

## Alternatives considered

- **Remove the layer barrels too** (`composites/index.ts`, `components/index.ts`). The count refuses:
  they fold hundreds of links into a few, and `#lib/components/index.ts` is the catalogue's public
  surface.
- **Leave the files and let the bundler skip them.** Rolldown has a
  [lazy barrel optimization](https://rolldown.rs/in-depth/lazy-barrel-optimization) for barrels
  marked free of side effects. It is off by default and marked experimental, and it saves build work
  only; the files and links stay.

## Decision

The per-component `index.ts` in `primitives/` and `composites/` can disappear. This goal proves it
and changes no production module. Applying it is a separate change: 76 files go, the importers are
edited by the command, and the rule "folder per component … + `index.ts` barrel" in
[components.md](../../../docs/blueprint/design/components.md) and [codebase-organization.md](../../../docs/codebase-organization.md)
has to change with it, or the layer grows back.

## Limits

- This page lives beside the code because every file under `docs/` is copied into five function
  bundles.
- Functions that only call another function are not counted, only modules.
- The 27 % is a count of modules, not a time.
- A path written inside a longer string, or in prose, is not seen. Two paths in
  `docs/blueprint/app-shell/component-organization.md` name removed files.
- The build comparison is one build per side.
