import { buildLlmsTxt } from '#lib/server/docs/llms-txt.ts';
import { getManifest } from '#lib/server/docs/manifest.ts';
import type { RequestHandler } from './$types';

/**
 * /llms.txt — the agent-facing URL map (llmstxt.org). Written by the build from the published
 * docs manifest the same build inlines, so it can never drift from /docs. Advertised via the
 * `Link` header the docsMarkdown hook stamps on every /docs response, and in robots.txt.
 */
export const prerender = true;

export const GET: RequestHandler = () =>
	new Response(buildLlmsTxt(getManifest()), {
		headers: {
			// text/plain like robots.txt: renders readably in a browser tab.
			'Content-Type': 'text/plain; charset=utf-8',
		},
	});
