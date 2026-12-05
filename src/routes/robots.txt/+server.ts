import { VERCEL_ENV } from '$app/env/private';
import type { RequestHandler } from './$types';

const SITEMAP_URL = 'https://www.v10r.dev/sitemap.xml';

/**
 * Reader state in an address: what a person narrowed or settled on a page, never a page of its own.
 * A crawler that follows these walks an address space with no end (docs/stack/ops/cost-safety.md);
 * the server also refuses to render them for non-interactive clients
 * (#lib/server/http/crawlable-address.ts). Repeated in every group, because a named group
 * replaces the `*` group.
 */
const READER_STATE_DISALLOWS = [
	...['cond', 'from', 'rel', 'kind', 'maturity', 'group', 'q'].map((parameter) => `Disallow: /*?*${parameter}=`),
	// The Atlas marks a selected record with `id`: one address per record and perspective, each a
	// drawing a crawler already has. Only there, because other pages name a record by `id`.
	'Disallow: /*ontology?*id=',
];

export const GET: RequestHandler = async () => {
	const vercelEnv = VERCEL_ENV ?? 'development';

	let body: string;

	if (vercelEnv === 'production') {
		body = [
			'User-agent: *',
			'Allow: /',
			// The experiences' state JSON and pictures are public, cacheable reads made for
			// readers that cannot run a page; the longer rule wins over `Disallow: /api/`.
			'Allow: /api/experiences/',
			'Disallow: /api/',
			'Disallow: /account/',
			...READER_STATE_DISALLOWS,
			'',
			// The Impressum and the Datenschutzerklärung are deliberately NOT disallowed for general crawlers.
			// It serves `X-Robots-Tag: noindex` — and a crawler that is blocked from
			// fetching never sees the noindex, which is how a bare URL still ends up
			// in an index via a backlink. Let them read it, then obey the noindex.
			'',
			// AI / LLM crawlers — scoped block, not a sitewide one.
			//
			// v10r is a pattern library that WANTS to be read by agents; the public
			// MCP endpoint exists for exactly that. So these agents keep full access
			// to the patterns, docs and showcases. What they do not get is the
			// Impressum and the Datenschutzerklärung, which carry a private postal address that has no business
			// in a training corpus or a scraped lead list. `Disallow` (not noindex)
			// because it stops the fetch itself — the only thing that keeps the
			// address out of a corpus is never sending it.
			//
			// Note: Google-Extended governs Gemini training only. It has no effect on
			// Google Search ranking or indexing, so it costs nothing to set.
			'User-agent: GPTBot',
			'User-agent: OAI-SearchBot',
			'User-agent: ChatGPT-User',
			'User-agent: ClaudeBot',
			'User-agent: anthropic-ai',
			'User-agent: Claude-Web',
			'User-agent: CCBot',
			'User-agent: Google-Extended',
			'User-agent: PerplexityBot',
			'User-agent: Bytespider',
			'User-agent: Amazonbot',
			'User-agent: Applebot-Extended',
			'User-agent: Meta-ExternalAgent',
			'User-agent: FacebookBot',
			'User-agent: cohere-ai',
			'User-agent: Diffbot',
			'User-agent: ImagesiftBot',
			'User-agent: Timpibot',
			'User-agent: Omgilibot',
			// A named group REPLACES the `*` group for that agent, so the base
			// disallows have to be repeated here or these agents would gain access
			// to everything `*` is kept out of.
			'Allow: /api/experiences/',
			'Disallow: /api/',
			'Disallow: /account/',
			...READER_STATE_DISALLOWS,
			'Disallow: /impressum',
			'Disallow: /de/impressum',
			'Disallow: /ru/impressum',
			'Disallow: /privacy',
			'Disallow: /de/privacy',
			'Disallow: /ru/privacy',
			'',
			// A comment, not an invented directive — no `Llms-Txt:` directive is
			// registered anywhere, and unknown directives are ignored anyway. The
			// real advertisement is the `Link: </llms.txt>; rel="llms-txt"` header
			// on every /docs response; this line is for humans reading robots.txt.
			'# Agent-facing URL map (llmstxt.org): https://www.v10r.dev/llms.txt',
			'',
			`Sitemap: ${SITEMAP_URL}`,
			'',
		].join('\n');
	} else {
		// preview & development — block all crawlers
		body = ['User-agent: *', 'Disallow: /', ''].join('\n');
	}

	return new Response(body, {
		headers: {
			'Content-Type': 'text/plain',
			// Content is frozen per environment and this is bot-hit by definition, so
			// every fetch was needlessly invoking the function. Matches the other agent
			// surfaces (/llms.txt, /sitemap.xml, /docs/**.md), which already do this.
			'Cache-Control': 'public, max-age=0, s-maxage=3600',
		},
	});
};
