/**
 * The **package browser** (C3D-02, issue #57): the whole product browser as one interactive 3D
 * view, built from the experience package and nothing else — `experience.json` (classes, moves,
 * the website's stage layout per state, model digests) and `glyphs.glb` (the kernel's triangles).
 * A chat host that can preview HTML runs it as is; a browser opens it from the site.
 *
 * | File | What it is |
 * |---|---|
 * | `package-browser.html` (the **package browser document**) | served next to the package: reads it from this site, or from the public GitHub repository when the site does not answer |
 * | `package-browser.md` (its guide) | what it is, the exact prompt, the provenance, and the same document in a code block to use as a preview: it names the package on www.v10r.dev, then on GitHub |
 *
 * The runtime is `package-browser-runtime.ts`. Nothing about the hierarchy, the geometry or the
 * layout is in the document: it carries the runtime, the address of the package and the SHA-256
 * the package was published with, so what it shows is the published package or says it is not.
 * Derived at build time (`bun run experiences:publication:build`); `package-browser.test.ts`
 * fails when a served file differs from what the sources give.
 */

import { UNFOLD_STAGES } from '#lib/glyphs/glyph-transition.ts';
import { WIDE_FROM } from '#lib/showcases/3d/product-browser/class-stage.ts';
import { srgbHex } from '#lib/styles/css-tokens.ts';
import { SITE_ORIGIN } from './experience-address.ts';
import { escapeXml, type PictureColors } from './glyph-picture.ts';
import { PACKAGE_BROWSER_SCRIPT } from './package-browser-runtime.ts';
import { productBrowserPath } from './product-browser-experience.ts';
import { PACKAGE_BROWSER_PATHS, PACKAGE_PATHS, PUBLICATION_INDEX_PATH } from './product-browser-publication-paths.ts';

/**
 * The package's folder on the public GitHub repository's default branch: the second source, used
 * when the site does not answer. The SHA-256 check tells whether it is the published revision.
 */
export const GITHUB_PUBLICATION_BASE = `https://raw.githubusercontent.com/ApeDevil/v10r/main/static${productBrowserPath('')}/`;

/** How long a move takes: the website's `TRANSITION_MS` (product browser page), checked by a test. */
export const PACKAGE_BROWSER_MOTION_MS = 560;

/** The fresh-session prompt of the real-host acceptance: the product's name, nothing else. */
export const PACKAGE_BROWSER_PROMPT =
	'Check out the Velociraptor 3D Product Browser and open it here so I can explore its 3D models.';

const absolute = (path: string) => `${SITE_ORIGIN}${path}`;
const fileName = (sitePath: string) => sitePath.slice(sitePath.lastIndexOf('/') + 1);
const folder = absolute(`${productBrowserPath('')}/`);

/** Where the document finds the package: next to itself when served, on the site when previewed. */
export type PackageBrowserForm = 'served' | 'preview';

function documentConfig(form: PackageBrowserForm, descriptionSha256: string, colors: PictureColors) {
	return {
		description: fileName(PACKAGE_PATHS.description),
		models: fileName(PACKAGE_PATHS.models),
		descriptionSha256,
		sources: [
			form === 'served'
				? { id: 'site', name: 'this site', base: '' }
				: { id: 'site', name: 'www.v10r.dev', base: folder },
			{ id: 'github', name: 'GitHub ApeDevil/v10r (main)', base: GITHUB_PUBLICATION_BASE },
		],
		start: '',
		wideFrom: WIDE_FROM,
		motionMs: PACKAGE_BROWSER_MOTION_MS,
		stages: UNFOLD_STAGES,
		background: [...colors.stage].map((channel) => Math.round(channel * 1000) / 1000),
	};
}

/** The package browser document: `served` reads the package next to it, `preview` names it on the site. */
export function packageBrowserDocument(
	form: PackageBrowserForm,
	descriptionSha256: string,
	colors: PictureColors,
): string {
	const stage = srgbHex(colors.stage);
	const ink = srgbHex(colors.ink);
	return [
		'<!doctype html>',
		'<html lang="en">',
		'<head>',
		'<meta charset="utf-8">',
		'<meta name="viewport" content="width=device-width, initial-scale=1">',
		'<title>3D Product Browser — Velociraptor (v10r), interactive in one view</title>',
		`<link rel="canonical" href="${absolute(PACKAGE_BROWSER_PATHS.document)}">`,
		`<style>body{margin:0;font:15px/1.45 system-ui,sans-serif;background:${stage};color:${ink}}main{max-width:60rem;margin:0 auto;padding:.75rem}h1{font-size:1.15rem;margin:.2rem 0}p{margin:.3rem 0}#wrap{position:relative}canvas{display:block;width:100%;touch-action:none;cursor:grab;outline-offset:2px}#labels button{transform:none;background:${stage}cc;border:0;padding:.1rem .2rem;font:inherit;font-size:13px;line-height:1.2;color:inherit;cursor:pointer;text-align:center}#labels button[disabled]{cursor:default;font-weight:600}nav button,p button{font:inherit;padding:.2rem .7rem;border:1px solid ${ink};border-radius:.35rem;background:transparent;color:inherit;cursor:pointer}nav button{border:0;padding:0;text-decoration:underline}button[disabled]{opacity:.55}pre{white-space:pre-wrap;font-size:12px;border-top:1px solid ${ink}33;padding-top:.5rem}@media (prefers-reduced-motion:reduce){*{scroll-behavior:auto}}</style>`,
		'</head>',
		'<body>',
		'<main>',
		'<h1>Velociraptor 3D Product Browser: heat pump classes as original 3D glyphs</h1>',
		'<p>Select a glyph (or its name) to unfold it into its kinds; select a glyph in the trail, Up or Back to return. Drag or arrow keys turn, wheel, pinch or + − zoom, 0 resets. The geometry is the glyph kernel’s own triangles, checked against the published package.</p>',
		'<nav id="trail" aria-label="Where you are"></nav>',
		'<div id="wrap"><canvas id="stage" tabindex="0" aria-label="The current product classes as 3D glyphs: select one to open it, drag to turn"></canvas><div id="labels"></div></div>',
		'<p><button type="button" data-act="back">Back</button> <button type="button" data-act="up">Up</button> <button type="button" data-zoom="0.8" aria-label="Zoom out">−</button> <button type="button" data-zoom="1.25" aria-label="Zoom in">+</button> <button type="button" data-act="reset">Reset view</button> <button type="button" data-act="copy">Copy state</button> <a id="continue" target="_blank" rel="noopener">Continue on v10r.dev</a></p>',
		'<section id="about" aria-live="polite"></section>',
		'<pre id="report" aria-live="polite">starting…</pre>',
		`<p style="font-size:12px">Source: the experience package of ${escapeXml(absolute(productBrowserPath('')))} (experience.json, glyphs.glb). The hierarchy is illustrative.</p>`,
		'</main>',
		`<script type="application/json" id="browser-config">${JSON.stringify(documentConfig(form, descriptionSha256, colors))}</script>`,
		`<script>${PACKAGE_BROWSER_SCRIPT}</script>`,
		'</body>',
		'</html>',
		'',
	].join('\n');
}

/** The guide (`package-browser.md`): what the browser is, how to open it, the preview document. */
export function packageBrowserGuide(descriptionSha256: string, modelsSha256: string, colors: PictureColors): string {
	const fence = '```';
	return [
		'# Velociraptor 3D Product Browser — open it here as one interactive 3D view',
		'',
		`The Velociraptor (v10r) 3D Product Browser — an illustrative heat pump hierarchy drawn as functional glyphs — as **one interactive 3D view** for a chat preview or a browser: the original 3D glyphs (the glyph kernel's own triangles, website colours), the complete hierarchy, and the website's moves. Select a glyph to unfold it into its kinds (Heat Pump → Air-to-Water → Split → Indoor Unit), select a glyph in the trail, **Up** or **Back** to return; drag to turn, wheel or pinch to zoom. [Website](${absolute(productBrowserPath(''))}) · [open the browser](${absolute(PACKAGE_BROWSER_PATHS.document)}) · [index of every class](${absolute(PUBLICATION_INDEX_PATH)}).`,
		'',
		'## Open it in this conversation',
		'',
		'Use the "Package browser document" below **exactly as it is**: copy it unchanged into one HTML code block and open its preview. It is small (the runtime only) and loads the package — `experience.json` and `glyphs.glb` — from www.v10r.dev, or from the public GitHub repository if the site does not answer. If the preview asks to allow outside resources, allow them: that is the package loading. Do not write a different viewer, redraw the glyphs or invent geometry: the document checks every model against the published digests and says so.',
		'',
		'The report under the view says, stage by stage, what happened: `retrieve` (which address answered), `integrity` (SHA-256 = published), `parse`, `identity` (every glyph digest = package), `render` (WebGL, pixels drawn), `interact`, `navigate`, `state` (the current class and its address on the website).',
		'',
		`In a browser: open ${absolute(PACKAGE_BROWSER_PATHS.document)} (add \`?class=heat-pump/air-to-water/split\` to start at a class, \`?source=github\` to load the package from GitHub).`,
		'',
		'## Provenance',
		'',
		'| File | SHA-256 |',
		'|---|---|',
		`| ${absolute(PACKAGE_PATHS.description)} | \`${descriptionSha256}\` |`,
		`| ${absolute(PACKAGE_PATHS.models)} | \`${modelsSha256}\` |`,
		'',
		`The same files are in the public repository: ${GITHUB_PUBLICATION_BASE}. \`experience.json\` lists every glyph's geometry digest (FNV-1a 32 over the primitives); the models are the glyph kernel's own triangles, derived at build time, never by hand.`,
		'',
		'## Package browser document',
		'',
		`${fence}html`,
		packageBrowserDocument('preview', descriptionSha256, colors).trim(),
		fence,
		'',
		'## What it is, and what it is not',
		'',
		"- It is the original geometry and hierarchy, placed by the website's own layout and moved with the website's unfold stages (branch, distribute, specialise), run by a small Velociraptor-authored runtime. It is not the website application itself, and nothing streams from a server.",
		'- Not carried: the shape-by-shape morph while a glyph specialises into a kind (the copy swaps half-way), functional motion (fans, flow), detail by size and the dark theme.',
		'- The host does not see which class is selected unless the reader tells it: **Copy state** puts the class and its website address on the clipboard.',
		'',
		`Acceptance prompt for a fresh conversation: "${PACKAGE_BROWSER_PROMPT}"`,
		'',
		'_The heat pump hierarchy is illustrative and incomplete on purpose; a glyph shows what a class is, not a particular product._',
		'',
	].join('\n');
}
