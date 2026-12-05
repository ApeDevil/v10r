/**
 * `/api/experiences/<id>/picture.svg?<address query>&theme=light|dark` — a standalone image of
 * one state, for readers that can only show an image (a chat answer, a link preview, an
 * `<img>`). Drawn by the experience's own renderer, colours resolved to plain sRGB. Experiences
 * without a picture (the form, the calculator) answer 404.
 *
 * Bundled data only. CDN-cacheable; cache misses pass a per-instance read gate. An SVG opened
 * directly is a document, so it is served under a CSP that runs and loads nothing.
 */

import { MAX_ADDRESS_LENGTH } from '#lib/experiences/experience-address.ts';
import { experiencePictureSvg } from '#lib/experiences/experience-pictures.ts';
import { referenceExperience } from '#lib/experiences/reference-experiences.ts';
import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import {
	createReadGate,
	experiencesSurfaceOn,
	pictureTokenColor,
	rejectionTally,
} from '#lib/server/experiences/index.ts';
import { rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { EXPERIENCES_SURFACE } from '$app/env/private';
import type { RequestHandler } from './$types';

const gate = createReadGate();
const rejections = rejectionTally();

const text = (status: number, message: string) =>
	new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

export const GET: RequestHandler = async ({ params, url, getClientAddress }) => {
	if (!experiencesSurfaceOn(EXPERIENCES_SURFACE)) return text(404, 'The experiences surface is switched off.');
	const entry = referenceExperience(params.experience);
	if (!entry?.picture) return text(404, 'No picture for that experience.');
	if (url.search.length > MAX_ADDRESS_LENGTH) return text(414, 'The query is too long.');
	const ip = getClientAddress();
	const admitted = await gate.admit(`ip:${normalizeIpKey(ip) ?? ip}`);
	if (!admitted.success) {
		rejections.note('picture');
		return rateLimitResponse(admitted.reset);
	}
	const reading = entry.contract.addressing.fromParams(url.searchParams);
	if (reading.state === undefined)
		return text(400, reading.issues.map((issue) => issue.message).join(' ') || 'No such state.');
	const theme = url.searchParams.get('theme') === 'dark' ? 'dark' : 'light';
	const svg = experiencePictureSvg(entry.contract.id, reading.state, pictureTokenColor, theme);
	if (!svg) return text(404, 'No picture for that experience.');
	return new Response(svg, {
		headers: {
			'Content-Type': 'image/svg+xml; charset=utf-8',
			'Access-Control-Allow-Origin': '*',
			'Cache-Control': 'public, max-age=3600, s-maxage=86400',
			'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
		},
	});
};
