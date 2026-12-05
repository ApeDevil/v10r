/**
 * The shell preferences this device holds, read in the browser.
 *
 * A rendered page gets them from the request's cookies in the layout load. A page the CDN served
 * as a file was written before any visitor existed (#lib/server/http/static-delivery.ts), so the
 * layout reads the same three cookies here instead: theme, sidebar width and style. `app.html`
 * has already put all three on <html> before first paint; this gives the shell state the same
 * answer, so hydration does not undo it.
 */
import { parseStyleCookie, STYLE_COOKIE_NAME } from '#lib/styles/random/cookie.ts';
import type { ResolvedStyle } from '#lib/styles/random/types.ts';
import type { Theme } from '#lib/types/db-enums.ts';
import { parseSidebarWidth, SIDEBAR_WIDTH } from './sidebar-width.ts';

/** Display names by id. MIRROR of the three style registries (held equal by device-shell.test.ts). */
const STYLE_NAMES: Record<string, string> = {
	P0: 'High Contrast',
	P1: 'Ocean',
	P2: 'Sunset',
	P3: 'Forest',
	P4: 'Neon Lime',
	P5: 'Deep Violet',
	P6: 'Terracotta',
	P7: 'Midnight',
	T1: 'Clean',
	T2: 'Editorial',
	T3: 'Technical',
	T4: 'Display',
	T5: 'Rounded',
	R1: 'Sharp',
	R2: 'Smooth',
	R3: 'Round',
};

export interface DeviceShell {
	themeMode: Theme;
	sidebarWidth: number;
	/** Null when the cookie names a style this table does not know: keep what the page carries. */
	style: ResolvedStyle | null;
}

const cookie = (all: string, name: string): string | undefined =>
	all
		.split('; ')
		.find((pair) => pair.startsWith(`${name}=`))
		?.slice(name.length + 1);

/** `cookies` is `document.cookie`. */
export function deviceShell(cookies: string): DeviceShell {
	const theme = cookie(cookies, 'theme');
	let style: ResolvedStyle | null = null;
	try {
		const config = parseStyleCookie(decodeURIComponent(cookie(cookies, STYLE_COOKIE_NAME) ?? ''));
		const names = config && [
			STYLE_NAMES[config.paletteId],
			STYLE_NAMES[config.typographyId],
			STYLE_NAMES[config.radiusId],
		];
		if (config && names?.every(Boolean))
			style = { ...config, paletteName: names[0], typographyName: names[1], radiusName: names[2] };
	} catch {
		// A malformed cookie is no cookie.
	}
	return {
		themeMode: theme === 'light' || theme === 'dark' ? theme : 'system',
		sidebarWidth: parseSidebarWidth(cookie(cookies, SIDEBAR_WIDTH.cookie)) ?? SIDEBAR_WIDTH.default,
		style,
	};
}
