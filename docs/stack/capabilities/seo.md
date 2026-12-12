# SEO & GEO

Dual strategy: traditional search engines (Google, Bing) and AI generative engines (ChatGPT, Perplexity, Claude).

## Why was it chosen?

The stack is SEO-favorable: SvelteKit SSR indexes reliably, the Svelte compiler keeps Core Web Vitals fast, and URL-based i18n subpaths (`/de/`, `/ru/`) are search-friendly. Meta tags emit via `<svelte:head>` + Paraglide (Open Graph, hreflang, canonical).

## Known limitations

- **GEO is an emerging field** — no control over AI training data; citation/reference rates aren't guaranteed and tracking tools are paid.

## Implementation

### Canonical + hreflang

`src/routes/[[locale=locale]]/+layout.svelte` emits a **self-referential canonical** per locale — `/de/blog` canonicals to `/de/blog`, never to `/blog`. De-localizing the canonical would tell Google translated pages are duplicates and suppress them from the index.

hreflang alternates cover all locales + `x-default` (pointing to the en/unprefixed URL). The sitemap repeats these alternate links so both signals are consistent.

See `docs/blueprint/i18n.md` §Canonical and §Hreflang Tags for the pattern.

### Sitemap

`/sitemap.xml` is a sitemap index the build writes as a file, naming two sitemaps:

- `/sitemap-pages.xml` — every page the build writes, from the code catalogs (showcases, workflows, studio, product browser with its image entries, experience package). A file: it changes only when a build does, so a deploy is its invalidation.
- `/sitemap-blog.xml` — the blog index and every published post. Posts are published at run time, so this one stays a function, CDN-cached for 1h (`s-maxage=3600`; 5 min while the database is unreachable), and any query is redirected to the bare address before the database is read.

Shared XML in `src/lib/utils/sitemap-xml.ts`. Each sitemap emits 3 `<url>` blocks per logical page (en unprefixed, `/de`, `/ru` prefixed), each with reciprocal `xhtml:link rel="alternate"` hreflang tags + `x-default`. `<lastmod>` only on blog posts (from `publishedAt`); omitted on static pages. `<priority>` and `<changefreq>` omitted (Google ignores them).

### robots.txt

`src/routes/robots.txt/+server.ts` — prerendered, so `VERCEL_ENV` is read at build time; `vr dp` builds with `VERCEL_ENV=production`, and any other build writes the disallow-all file:
- **Production**: `Allow: /`, blocks `/api/`, `/account/`, `/de/account/`, `/ru/account/`; absolute `Sitemap:` URL.
- **Preview / development**: `Disallow: /` — blocks indexing of preview deployments (Vercel only auto-noindexes `*.vercel.app`, not custom-domain previews).

The old `static/robots.txt` was deleted — a static file shadows the route. `/llms.txt` is prerendered the same way, from the docs manifest of the same build.

## Related

- [../core/sveltekit.md](../core/sveltekit.md) - SSR capabilities
- [../i18n/paraglide.md](../i18n/paraglide.md) - URL-based i18n, hreflang strategy
- [../ops/deployment.md](../ops/deployment.md) - Edge hosting
- [../../blueprint/i18n.md](../../blueprint/i18n.md) - Canonical + hreflang implementation patterns
