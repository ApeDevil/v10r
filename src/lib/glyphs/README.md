# Glyphs

Functional 3D glyphs as plain data: small pictures of what a product class is, drawn the same
as SVG and as WebGL, and able to unfold into one another. Framework-free; no DOM, no three.

The why, the invariants and the measurements: `docs/blueprint/3d/product-browser.md`.

| File | Responsibility |
|---|---|
| `glyph-definition.ts` | What an author writes: solids (box, cylinder, prism), features with their `relevance` and `detail`, members, specialisation by `from` |
| `glyph-pose.ts` | Definition → lineage → resolved glyph → flat pose of placed solids |
| `glyph-faces.ts` | Pose → faces with outward normals; the only place geometry is made |
| `glyph-shading.ts` | One light, one mix: the percentage and the colour both backends use |
| `glyph-look.ts` | What each relevance means on screen: opacity, wash and shading contrast, as whole numbers both backends draw |
| `isometric-projection.ts` | The fixed view, the picture frame, the exact paint order of solids |
| `svg-backend.ts` | Faces → SVG path data, back to front, and the one statement of a path's fill |
| `glyph-vertices.ts` | Faces → one position and RGBA buffer for a WebGL backend: solid triangles, then see-through ones back to front |
| `glyph-transition.ts` | Blend of two poses, and the frame between two stage layouts (unfold, collapse, travel), as pure functions of `t` |
| `glyph-narrative.ts` | Narrative progress read from a reading place, and the pose at any progress along a path of chapters and interludes (a spatial narrative; the pattern Scroll-Driven Spatial Transformation) |
| `glyph-validation.ts` | Findings as data: references, cycles, bounds, intersections, budgets |
| `glyph-budget.ts` | The level and transfer budgets |

The Svelte side is `#lib/components/3d/glyphs/` (`GlyphSvg`, `GlyphCanvas`, the tone tokens).
A glyph family lives with what it depicts, for example
`#lib/showcases/3d/product-browser/heat-pump-glyphs.ts`.
