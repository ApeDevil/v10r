/**
 * The SVG drawing's own elements, kept by key and changed by hand: what the same document costs without a framework.
 */
import { GLYPH_SHADE_TOKEN, GLYPH_TONE_TOKENS, GLYPH_WASH_TOKEN } from '#lib/components/3d/glyphs/glyph-tone-tokens.ts';
import type { GlyphPose } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphSvgPath, svgFill, svgPaths } from '#lib/glyphs/svg-backend.ts';

interface Kept {
	element: SVGPathElement;
	d: string;
	fill: string;
	opacity: number;
}

const fillOf = (path: GlyphSvgPath) =>
	svgFill(
		path,
		(tone) => `var(--${GLYPH_TONE_TOKENS[tone]})`,
		`var(--${GLYPH_SHADE_TOKEN})`,
		`var(--${GLYPH_WASH_TOKEN})`,
	);

export class ElementDrawing {
	#kept = new Map<string, Kept>();
	#svg: SVGSVGElement;

	constructor(svg: SVGSVGElement) {
		this.#svg = svg;
	}

	draw(pose: GlyphPose, viewBox: string) {
		this.#svg.setAttribute('viewBox', viewBox);
		const next = new Map<string, Kept>();
		for (const path of svgPaths(pose)) {
			const fill = fillOf(path);
			const kept = this.#kept.get(path.key) ?? {
				element: document.createElementNS('http://www.w3.org/2000/svg', 'path'),
				d: '',
				fill: '',
				opacity: 1,
			};
			this.#kept.delete(path.key);
			if (kept.d !== path.d) {
				kept.d = path.d;
				kept.element.setAttribute('d', path.d);
			}
			if (kept.fill !== fill) {
				kept.fill = fill;
				kept.element.setAttribute('fill', fill);
			}
			if (kept.opacity !== path.opacity) {
				kept.opacity = path.opacity;
				if (path.opacity < 1) kept.element.setAttribute('fill-opacity', String(path.opacity));
				else kept.element.removeAttribute('fill-opacity');
			}
			next.set(path.key, kept);
		}
		for (const { element } of this.#kept.values()) element.remove();
		let at = this.#svg.firstElementChild;
		for (const { element } of next.values()) {
			if (element === at) at = at.nextElementSibling;
			else this.#svg.insertBefore(element, at);
		}
		this.#kept = next;
	}
}
