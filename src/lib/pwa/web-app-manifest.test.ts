import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { baseLocale, locales } from '#lib/i18n/index.ts';
import { entries, GET } from '../../routes/[[locale=locale]]/manifest.webmanifest/+server.ts';
import { webAppManifestHref } from './web-app-manifest';

const PNG_WIDTH_OFFSET = 16;

async function manifestOf(locale: string | undefined) {
	const response = await GET({ params: { locale } } as never);
	return { type: response.headers.get('content-type'), manifest: await response.json() };
}

describe('web app manifest per language', () => {
	it('prerenders exactly the addresses the pages link', async () => {
		const files = (await entries()).map(({ locale }) =>
			locale ? `/${locale}/manifest.webmanifest` : '/manifest.webmanifest',
		);
		expect(files.sort()).toEqual(locales.map(webAppManifestHref).sort());
	});

	it('changes the texts with the language and nothing that identifies the installed app', async () => {
		const { manifest: base, type } = await manifestOf(undefined);
		expect(type).toBe('application/manifest+json');
		expect(base).toMatchObject({ id: '/', start_url: '/', scope: '/', display: 'standalone', lang: baseLocale });
		for (const locale of locales.filter((l) => l !== baseLocale)) {
			const { manifest } = await manifestOf(locale);
			expect(manifest.lang).toBe(locale);
			expect(manifest.description).not.toBe(base.description);
			const texts = { name: base.name, short_name: base.short_name, description: base.description, lang: base.lang };
			expect({ ...manifest, ...texts }).toEqual(base);
		}
	});

	it('answers an unknown language with the base manifest', async () => {
		expect((await manifestOf('xx')).manifest.lang).toBe(baseLocale);
	});

	it('names icons that exist at the size they declare, a maskable set included', async () => {
		const { icons } = (await manifestOf(undefined)).manifest as {
			icons: { src: string; sizes: string; purpose?: string }[];
		};
		for (const { src, sizes } of icons) {
			const png = readFileSync(`static${src}`);
			const width = png.readUInt32BE(PNG_WIDTH_OFFSET);
			const height = png.readUInt32BE(PNG_WIDTH_OFFSET + 4);
			expect(`${width}x${height}`).toBe(sizes);
		}
		for (const purpose of [undefined, 'maskable']) {
			expect(icons.filter((icon) => icon.purpose === purpose).map((icon) => icon.sizes)).toEqual([
				'192x192',
				'512x512',
			]);
		}
	});
});
