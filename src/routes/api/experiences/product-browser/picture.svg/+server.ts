/**
 * `/api/experiences/product-browser/picture.svg?class=<id>&theme=light|dark` — a standalone image
 * of one product-browser state, for readers that can only show an image (a chat answer, a link
 * preview, an `<img>`). Same stage and glyphs as the website, colours resolved to plain sRGB.
 * Static data from the bundled glyph library; no data access. CDN-cacheable.
 */

import { PRODUCT_BROWSER_EXPERIENCE } from '#lib/experiences/product-browser-experience.ts';
import { pictureSvg } from '#lib/experiences/product-browser-picture.ts';
import { pictureTokenColor } from '#lib/server/experiences/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) => {
	const state = PRODUCT_BROWSER_EXPERIENCE.parseState({ classId: url.searchParams.get('class') ?? '' });
	if (!state) return new Response('No such product class.', { status: 404, headers: { 'Content-Type': 'text/plain' } });
	const theme = url.searchParams.get('theme') === 'dark' ? 'dark' : 'light';
	return new Response(pictureSvg(state, pictureTokenColor, theme), {
		headers: {
			'Content-Type': 'image/svg+xml; charset=utf-8',
			'Access-Control-Allow-Origin': '*',
			'Cache-Control': 'public, max-age=3600, s-maxage=86400',
			// An SVG opened directly is a document: it may run nothing and load nothing.
			'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
		},
	});
};
