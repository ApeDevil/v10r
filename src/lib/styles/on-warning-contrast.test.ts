/**
 * `--color-on-warning` is content on a filled warning surface, as `on-primary` is on primary;
 * `--color-warning-fg` is warning text on a neutral or tinted surface (`warning-bg`,
 * `warning-light`). The two may resolve to the same value in a theme and still be different
 * concepts (`docs/blueprint/design/tokens.md`, Stage 8E). This test reads both themes from
 * `src/app.css` and holds the contrast each pair is used for: WCAG AA for text (4.5:1), 3:1 for
 * icons and other non-text content.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { interpolate, parse, wcagContrast } from 'culori';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'src/app.css'), 'utf8');

/** The first block that opens with `selector {`, read up to its closing brace. */
function block(selector: string): string {
	const start = css.indexOf(`${selector} {`);
	if (start < 0) throw new Error(`no ${selector} block in app.css`);
	return css.slice(start, css.indexOf('\n}', start));
}

function token(scope: string, name: string): string {
	const match = block(scope).match(new RegExp(`--${name}:\\s*([^;]+);`));
	if (!match) throw new Error(`--${name} is not defined in ${scope}`);
	return match[1].trim();
}

const contrast = (a: string, b: string) => {
	const fg = parse(a);
	const bg = parse(b);
	if (!fg || !bg) throw new Error(`unparseable colour: ${a} / ${b}`);
	return wcagContrast(fg, bg);
};

const AA_TEXT = 4.5;
const NON_TEXT = 3;

describe.each([
	['light', ':root'],
	['dark', '.dark'],
])('warning tokens, %s theme', (_theme, scope) => {
	const warning = token(scope, 'color-warning');
	const onWarning = token(scope, 'color-on-warning');
	const warningFg = token(scope, 'color-warning-fg');

	it('on-warning reads as text on the filled warning surface', () => {
		expect(contrast(onWarning, warning)).toBeGreaterThanOrEqual(AA_TEXT);
	});

	it('the inverted pair (warning text on an on-warning fill) reads as text too', () => {
		expect(contrast(warning, onWarning)).toBeGreaterThanOrEqual(AA_TEXT);
	});

	it('an icon at 80% opacity on the fill stays above the non-text minimum', () => {
		const fg = parse(onWarning);
		const bg = parse(warning);
		if (!fg || !bg) throw new Error('unparseable');
		// Composite the icon over the fill in sRGB, the way the browser paints `opacity: 0.8`.
		const composited = interpolate([bg, fg], 'rgb')(0.8);
		expect(wcagContrast(composited, bg)).toBeGreaterThanOrEqual(NON_TEXT);
	});

	it('warning-fg reads as text on the tinted warning surfaces it is used on', () => {
		expect(contrast(warningFg, token(scope, 'color-warning-bg'))).toBeGreaterThanOrEqual(AA_TEXT);
		expect(contrast(warningFg, token(scope, 'color-warning-light'))).toBeGreaterThanOrEqual(AA_TEXT);
	});
});
