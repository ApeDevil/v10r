import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { resolveColor, tokenBlock } from '#lib/styles/css-tokens.ts';
import { glyphModelsGlb, modelPalette } from './glyph-models.ts';
import { pictureColors } from './glyph-picture.ts';
import {
	GITHUB_PUBLICATION_BASE,
	PACKAGE_BROWSER_MOTION_MS,
	PACKAGE_BROWSER_PROMPT,
	packageBrowserDocument,
	packageBrowserGuide,
	packageBrowserLaunch,
	packageBrowserScript,
	scriptIntegrity,
} from './package-browser.ts';
import { PACKAGE_BROWSER_SCRIPT } from './package-browser-runtime.ts';
import { LAYOUT_WIDTHS, modelDigests, PACKAGE_GLYPHS } from './product-browser-package.ts';
import { PACKAGE_BROWSER_PATHS, PACKAGE_PATHS } from './product-browser-publication-paths.ts';

const ROOT = join(__dirname, '../../..');
const served = (sitePath: string) => readFileSync(join(ROOT, 'static', sitePath));
const tokens = tokenBlock(readFileSync(join(ROOT, 'src/app.css'), 'utf8'), ':root');
const colors = pictureColors((token: string) => resolveColor(token, tokens), 'light');
const STALE = 'stale: run `bun run experiences:publication:build`';
const sha256 = (bytes: Buffer | Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');

const descriptionText = served(PACKAGE_PATHS.description).toString('utf8');
const descriptionSha = sha256(descriptionText);
const glb = served(PACKAGE_PATHS.models);
interface LayoutItem {
	key: string;
	glyph: string;
	role: 'trail' | 'shown';
	box: number[];
	label?: number[];
	from?: string;
}
interface Layout {
	aspect: number;
	items: LayoutItem[];
}
interface State {
	layout: Record<string, Layout>;
	page: string;
}
const description = JSON.parse(descriptionText) as {
	models: {
		sha256: string;
		bytes: number;
		nodes: { glyph: string; digest: string }[];
		browser: { guide: string; document: string; script: string };
	};
	entry: State;
	classes: (State & { id: string; glyph: string })[];
};

describe('the package browser (C3D-02)', () => {
	it('serves the document and the guide exactly as the sources derive them, for the package as served', () => {
		expect(served(PACKAGE_BROWSER_PATHS.document).toString('utf8'), STALE).toBe(
			packageBrowserDocument('served', descriptionSha, colors),
		);
		const script = packageBrowserScript(descriptionSha, colors);
		expect(served(PACKAGE_BROWSER_PATHS.script).toString('utf8'), STALE).toBe(script);
		expect(served(PACKAGE_BROWSER_PATHS.guide).toString('utf8'), STALE).toBe(
			packageBrowserGuide(descriptionSha, sha256(glb), colors, script),
		);
	});

	it('names the models by SHA-256 and every glyph by its geometry digest, as the kernel derives them', () => {
		const built = glyphModelsGlb(glyphLibrary(HEAT_PUMP_GLYPHS), PACKAGE_GLYPHS, modelPalette(colors));
		expect(Buffer.compare(glb, Buffer.from(built.glb))).toBe(0);
		expect(description.models.sha256).toBe(sha256(glb));
		expect(description.models.bytes).toBe(glb.length);
		const digests = modelDigests(built.glb);
		expect(description.models.nodes.map((node) => [node.glyph, node.digest])).toEqual([...digests]);
		// C3D-01's one glyph has the same digest inside the whole set.
		expect(digests.get('heat-pump')).toBe('ea62bad6');
	});

	it('publishes every state with the website layout, for every class and the entry, each glyph a model', () => {
		const glyphs = new Set(description.models.nodes.map((node) => node.glyph));
		const states: [string, State][] = [
			['', description.entry],
			...description.classes.map((c) => [c.id, c] as [string, State]),
		];
		expect(states).toHaveLength(HEAT_PUMP_CLASSES.length + 1);
		for (const [id, state] of states) {
			const view = classView(HEAT_PUMP_CLASSES, id);
			if (!view) throw new Error(`no view for ${id}`);
			for (const width of LAYOUT_WIDTHS) {
				const layout = state.layout[width];
				expect(layout.aspect, `${id} ${width}`).toBeGreaterThan(0);
				const trail = layout.items.filter((item) => item.role === 'trail').map((item) => item.key);
				const shown = layout.items.filter((item) => item.role === 'shown').map((item) => item.key);
				expect(trail).toEqual(view.trail.map((entry) => entry.id));
				expect(shown).toEqual(view.shown.map((entry) => entry.id));
				for (const item of layout.items) {
					expect(glyphs.has(item.glyph), item.glyph).toBe(true);
					// A glyph box is square on the stage: width share × W = height share × H, and H = W / aspect.
					expect(item.box[2]).toBeCloseTo(item.box[3] / layout.aspect, 0);
					if (item.role === 'shown') expect(item.label).toHaveLength(4);
				}
			}
		}
		// Every kind can be reached by opening its parent: the shown items of a parent are its children.
		for (const entry of HEAT_PUMP_CLASSES.filter((c) => c.id.includes('/'))) {
			const parent = description.classes.find((c) => c.id === entry.id.slice(0, entry.id.lastIndexOf('/')));
			expect(parent?.layout.wide.items.some((item) => item.key === entry.id && item.role === 'shown')).toBe(true);
		}
	});

	it('runs as a preview: the guide carries the document that names the package on the site and on GitHub', () => {
		const guide = served(PACKAGE_BROWSER_PATHS.guide).toString('utf8');
		const preview = packageBrowserDocument('preview', descriptionSha, colors);
		expect(guide).toContain(`\`\`\`html\n${preview.trim()}\n\`\`\``);
		expect(preview).toContain('"base":"https://www.v10r.dev/showcases/3d/product-browser/"');
		expect(preview).toContain(`"base":"${GITHUB_PUBLICATION_BASE}"`);
		expect(preview).toContain(`"descriptionSha256":"${descriptionSha}"`);
		expect(guide).toContain(PACKAGE_BROWSER_PROMPT);
		expect(description.models.browser.guide).toBe(`https://www.v10r.dev${PACKAGE_BROWSER_PATHS.guide}`);
		// Small enough to copy into a preview and to serve: the runtime only, no data.
		expect(Buffer.byteLength(preview)).toBeLessThan(24 * 1024);
		expect(gzipSync(preview).length).toBeLessThan(10 * 1024);
	});

	it('launches compactly: the guide leads with a few lines that load the published script under SRI (#59)', () => {
		const guide = served(PACKAGE_BROWSER_PATHS.guide).toString('utf8');
		const script = served(PACKAGE_BROWSER_PATHS.script);
		const launch = packageBrowserLaunch(scriptIntegrity(script.toString('utf8')));
		expect(guide.indexOf(launch.trim())).toBeGreaterThan(0);
		expect(guide.indexOf(launch.trim())).toBeLessThan(guide.indexOf('## Package browser document'));
		expect(launch).toContain('src="https://www.v10r.dev/showcases/3d/product-browser/package-browser.js"');
		expect(launch).toContain(`integrity="sha384-${createHash('sha384').update(script).digest('base64')}"`);
		expect(launch).toContain('crossorigin="anonymous"');
		expect(Buffer.byteLength(launch)).toBeLessThan(1024);
		// The script is the document's runtime, view and preview configuration, nothing more.
		const text = script.toString('utf8');
		expect(text.endsWith(`${PACKAGE_BROWSER_SCRIPT}\n`)).toBe(true);
		expect(text).toContain(`"descriptionSha256":"${descriptionSha}"`);
		expect(text).toContain(`"base":"${GITHUB_PUBLICATION_BASE}"`);
		expect(text).toContain('f.sources[0].base=u.slice(');
		expect(() => new Function(text)).not.toThrow();
		expect(description.models.browser.script).toBe(`https://www.v10r.dev${PACKAGE_BROWSER_PATHS.script}`);
		expect(description.models.browser.document).toBe(`https://www.v10r.dev${PACKAGE_BROWSER_PATHS.document}`);
	});

	it('embeds as is: plain script with no template interpolation or backslash', () => {
		expect(PACKAGE_BROWSER_SCRIPT).not.toContain('${');
		expect(PACKAGE_BROWSER_SCRIPT).not.toContain('\\');
		expect(() => new Function(PACKAGE_BROWSER_SCRIPT)).not.toThrow();
	});

	it('moves as long as the website does', () => {
		const page = readFileSync(
			join(ROOT, 'src/routes/[[locale=locale]]/(public)/showcases/3d/product-browser/[...class]/+page.svelte'),
			'utf8',
		);
		expect(page).toContain(`const TRANSITION_MS = ${PACKAGE_BROWSER_MOTION_MS};`);
	});
});
