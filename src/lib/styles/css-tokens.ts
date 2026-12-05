/**
 * Reading design tokens out of `src/app.css`, the one source of colour, for code that draws
 * outside the app's stylesheet: an MCP Apps View (inlined at build time) and a standalone
 * picture (resolved to plain sRGB, because an image renderer may know neither custom
 * properties, `oklch()` nor `color-mix()`). Framework-free; no DOM.
 */

/** The declarations of one top-level block (`:root {` / `.dark {`) of a stylesheet, by name. */
export function tokenBlock(css: string, selector: string): Map<string, string> {
	const start = css.indexOf(`\n${selector} {`);
	if (start === -1) throw new Error(`the stylesheet has no top-level "${selector} {" block`);
	const end = css.indexOf('\n}', start);
	const block = css.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, '');
	const tokens = new Map<string, string>();
	for (const match of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
		tokens.set(match[1], match[2].replace(/\s+/g, ' ').trim());
	}
	return tokens;
}

/** Every custom property a text names through `var(--…)`. */
export const varNames = (text: string): string[] =>
	[...text.matchAll(/var\(\s*(--[a-z0-9-]+)/g)].map((match) => match[1]);

/** An sRGB colour, each channel 0–1 (gamma-encoded, as CSS `color-mix(in srgb, …)` mixes them). */
export type Srgb = readonly [number, number, number];

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** CSS Color 4 `oklch()` → gamma-encoded sRGB, clipped to the gamut. */
export function oklchToSrgb(lightness: number, chroma: number, hueDegrees: number): Srgb {
	const hue = (hueDegrees * Math.PI) / 180;
	const a = chroma * Math.cos(hue);
	const b = chroma * Math.sin(hue);
	const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const linear = [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	];
	const encode = (channel: number) => {
		const c = clamp01(channel);
		return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
	};
	return [encode(linear[0]), encode(linear[1]), encode(linear[2])];
}

/**
 * A token's colour, following `var(--…)` references through `tokens`. Understands the forms
 * `app.css` uses for colours: `oklch(L C H)`, `#rrggbb` and a bare `var()`. Anything else is
 * undefined: the caller decides what an unreadable token means.
 */
export function resolveColor(name: string, tokens: ReadonlyMap<string, string>, depth = 0): Srgb | undefined {
	const value = tokens.get(name);
	if (value === undefined || depth > 8) return undefined;
	const reference = /^var\(\s*(--[a-z0-9-]+)\s*\)$/.exec(value);
	if (reference) return resolveColor(reference[1], tokens, depth + 1);
	const oklch = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*\)$/.exec(value);
	if (oklch) {
		const lightness = Number(oklch[1]) / (oklch[2] === '%' ? 100 : 1);
		return oklchToSrgb(lightness, Number(oklch[3]), Number(oklch[4]));
	}
	const hex = /^#([0-9a-f]{6})$/i.exec(value);
	if (hex) {
		const n = Number.parseInt(hex[1], 16);
		return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
	}
	return undefined;
}

/** `color-mix(in srgb, a share%, b)` with `share` 0–100. */
export function mixSrgb(a: Srgb, share: number, b: Srgb): Srgb {
	const p = clamp01(share / 100);
	return [a[0] * p + b[0] * (1 - p), a[1] * p + b[1] * (1 - p), a[2] * p + b[2] * (1 - p)];
}

export function srgbHex(color: Srgb): string {
	return `#${color
		.map((channel) =>
			Math.round(clamp01(channel) * 255)
				.toString(16)
				.padStart(2, '0'),
		)
		.join('')}`;
}
