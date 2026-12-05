import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	PALETTE_REGISTRY,
	RADIUS_REGISTRY,
	resolveStyle,
	STATIC_DELIVERY_STYLE,
	serializeStyleCookie,
	TYPOGRAPHY_REGISTRY,
} from '#lib/styles/random/index.ts';
import { deviceShell } from './device-shell.ts';

const styleCookie = (config: Parameters<typeof serializeStyleCookie>[0]) =>
	`v10r_style=${encodeURIComponent(serializeStyleCookie(config))}`;

describe('device shell', () => {
	it('resolves every registered style to the names the registries give it', () => {
		for (const palette of PALETTE_REGISTRY)
			for (const typography of TYPOGRAPHY_REGISTRY)
				for (const radius of RADIUS_REGISTRY) {
					const config = { paletteId: palette.id, typographyId: typography.id, radiusId: radius.id };
					expect(deviceShell(styleCookie(config)).style).toEqual(resolveStyle(config));
				}
	});

	it('reads theme, sidebar width and style from one cookie string', () => {
		const shell = deviceShell(`theme=dark; sidebar-width=200; ${styleCookie(STATIC_DELIVERY_STYLE)}; other=1`);
		expect(shell).toEqual({ themeMode: 'dark', sidebarWidth: 200, style: STATIC_DELIVERY_STYLE });
	});

	it('falls back like the server: system theme, default width, no style', () => {
		expect(deviceShell('')).toEqual({ themeMode: 'system', sidebarWidth: 240, style: null });
		expect(deviceShell('theme=neon; sidebar-width=9999; v10r_style=%7Bnot-json').style).toBeNull();
		// A custom palette is resolved by the server; the routing table sends that visitor there.
		expect(
			deviceShell('v10r_style=%7B%22pid%22%3A%22CP_1%22%2C%22tid%22%3A%22T1%22%2C%22rid%22%3A%22R1%22%2C%22v%22%3A1%7D')
				.style,
		).toBeNull();
	});

	it('the style a static page carries is a registered one', () => {
		expect(resolveStyle(STATIC_DELIVERY_STYLE)).toEqual(STATIC_DELIVERY_STYLE);
	});

	it('app.html picks a random style from exactly the registered ids', () => {
		const html = readFileSync(join(process.cwd(), 'src/app.html'), 'utf8');
		const picks = html.match(
			/pid: `P\$\{pick\((\d+), (\d+)\)\}`, tid: `T\$\{pick\((\d+), (\d+)\)\}`, rid: `R\$\{pick\((\d+), (\d+)\)\}`/,
		);
		if (!picks) throw new Error('app.html: the random style pick was not found');
		const ids = (prefix: string, count: string, first: string) =>
			Array.from({ length: Number(count) }, (_, index) => `${prefix}${Number(first) + index}`);
		expect(ids('P', picks[1], picks[2])).toEqual(PALETTE_REGISTRY.map((palette) => palette.id));
		expect(ids('T', picks[3], picks[4])).toEqual(TYPOGRAPHY_REGISTRY.map((typography) => typography.id));
		expect(ids('R', picks[5], picks[6])).toEqual(RADIUS_REGISTRY.map((radius) => radius.id));
	});
});
