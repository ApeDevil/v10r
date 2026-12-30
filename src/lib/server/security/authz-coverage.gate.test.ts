/**
 * AUTHZ COVERAGE GATE — every server-side entry point must declare how it is protected.
 *
 * SvelteKit cannot gate a `+server.ts` by folder position: layouts do not run
 * for endpoints, so no amount of route nesting protects one. Form actions in
 * `+page.server.ts` are the same — a `+layout.server.ts` load does not run
 * before an action. Every one of these files is individually responsible.
 *
 * The rule: a surface either references a recognised guard scheme, or it appears
 * in an allowlist WITH a reason. There is no third option, and the reason is
 * data rather than a comment so it shows up in review.
 *
 * Two scans: `+server.ts` under `src/routes/api`, and everything else — every
 * file exporting `actions`, plus the `+server.ts` outside `/api`. A public
 * `+page.server.ts` form action is neither under `/api` nor named `+server.ts`,
 * and one `+page.server.ts` sits INSIDE `src/routes/api`, so a scan of `/api`
 * endpoints alone cannot see them. The two scans keep separate allowlists
 * because their keys are relative to different roots.
 *
 * The scans prove a symbol is *mentioned*. The last block runs every handler, one
 * method and one form action at a time, as a caller who lacks the right, and proves
 * the refusal comes before any database statement or outbound request.
 *
 * `+server.ts` files are classified per exported method, so a guarded `GET`
 * beside an unguarded `DELETE` does not pass on the strength of its
 * neighbour. A guard token in the module preamble still counts for every method
 * in that file, because a shared helper defined at module scope is the normal
 * way to write this and flagging it would be a false positive.
 *
 * The scan classifies form actions per FILE; the run below covers each action.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RequestEvent } from '@sveltejs/kit';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const ROUTES_DIR = join(process.cwd(), 'src', 'routes');
const API_DIR = join(ROUTES_DIR, 'api');

/** Any of these in the source means the surface enforces something. */
const GUARD_PATTERNS: Array<{ scheme: string; re: RegExp }> = [
	{ scheme: 'session', re: /\bguardApiUser\b/ },
	{ scheme: 'blog-author', re: /\bguardApiBlogAuthor\b/ },
	{ scheme: 'admin', re: /\bguardApiAdmin\b/ },
	{ scheme: 'ai', re: /\bguardAiRequest\b/ },
	{ scheme: 'ownership', re: /\bguardPostOwnership\b|\bguardAssetOwnership\b/ },
	{ scheme: 'page-guard', re: /\brequireAdmin\b|\brequireAuth\b/ },
	{ scheme: 'bearer', re: /\bverify(Admin|Private)McpBearer\b|\bCRON_SECRET\b/ },
	{ scheme: 'hmac', re: /TELEGRAM_WEBHOOK_SECRET/ },
	/** An OAuth protected resource: bearer access token, audience, scope and per-request liveness. */
	{ scheme: 'oauth-resource', re: /\bverifyResourceAccess\b/ },
	{ scheme: 'cookie-actor', re: /\bverifyOwnerCookie\b|\bclearOwnerCookie\b/ },
	/**
	 * An inline session check. Many surfaces are guarded this way and call no
	 * named helper.
	 *
	 * Deliberately matches the REJECTION shape `if (!locals.user)`, not a bare
	 * mention of `locals.user`. Plenty of public routes read the session to
	 * personalise a response — `style/roll` persists a preference when someone
	 * happens to be signed in — and crediting that as authorization would hand
	 * out coverage no one enforces. "Refuses without a session" is a claim; "knows
	 * whether there is a session" is not.
	 */
	{ scheme: 'inline-session', re: /if\s*\(\s*!\s*locals\.(user|session)\b/ },
	/**
	 * A storage-namespace assertion. A route that takes a caller-supplied key and
	 * hands it to S3 with nothing in between lets an unauthenticated caller read
	 * every key in a shared bucket. A surface that pins the key namespace is
	 * guarded even though no session is involved, because the authority being
	 * checked is the object's, not the caller's.
	 */
	{ scheme: 'namespace-guard', re: /\bassert(Showcase|Blog|Imagemeta|Imagekit|Avatar)Key\b/ },
];

/**
 * `/api` endpoints that are public on purpose. Keys are relative to
 * `src/routes/api`. Each needs a reason someone can argue with — "it's fine" is
 * not a reason, and an entry going stale fails the test.
 */
const PUBLIC_ENDPOINTS: Record<string, string> = {
	'a2a/+server.ts':
		'A2A JSON-RPC for the deterministic architecture review agent. IP-rate-limited before parsing, body-capped; runs pure checks over the model in the request, reads and writes no stored data, keeps no task past the response (a fresh task store per request). GET is a bodiless 405.',
	'mcp/public/+server.ts': 'Read-only pattern registry. Origin-validated and rate-limited; exposes no user data.',
	'mcp/experiences/+server.ts':
		'Legacy anonymous experiences MCP: its frozen five read-only, stateless tools over the bundled reference experiences (LEGACY_EXPERIENCES_TOOLS), never a Lab tool. Origin-validated, the shared anonymous gate (per client and per instance, in process memory) before any work; no database, no outbound request, no stored state; EXPERIENCES_SURFACE=off answers 404. GET is a bodiless 405.',
	'mcp/velociraptor/+server.ts':
		'Velociraptor, the public anonymous distribution: only the owner-promoted read-only tools (VELOCIRAPTOR_PROMOTIONS; none promoted answers 404 not_released before any work). Origin-validated, the same shared anonymous gate as the legacy experiences MCP, so no added allowance; no database, no outbound request, no stored state; EXPERIENCES_SURFACE=off answers 404. GET is a bodiless 405.',
	'mcp/experiences/server-card/+server.ts':
		'MCP Server Card (SEP-2127) for the experiences MCP: static JSON from constants and the request origin. No data access.',
	'experiences/[experience]/state/+server.ts':
		'One state of a reference experience as JSON, computed from bundled contracts; the id is checked against the closed list and every parameter against its field. No data access; CDN-cacheable; per-instance read limit.',
	'experiences/[experience]/picture.svg/+server.ts':
		'A standalone SVG of one experience state, drawn from bundled data; id and parameters checked against closed lists and ranges. No data access; CDN-cacheable; per-instance read limit; served with a deny-all CSP.',
	'experiences/round/[round]/+server.ts':
		'Pins a presentation round for the experiences pages in a session cookie (never a grant: every exposure stays public and read-only); the round is checked against a closed list and the return path must be same-site.',
	'webhooks/stripe/+server.ts':
		'Stripe Sandbox webhook: anonymous by definition (Stripe posts it), authenticated by the Stripe-Signature HMAC over the raw body (readStripeSandboxDelivery, 5-minute tolerance). Answers 404 unless PAYMENTS_SURFACE=stripe-sandbox with a test key, a webhook secret and isolated storage, and never in production; IP-rate-limited and body-capped before verification; live events refused before any write; credits only through the attempt it matches (session, attempt id, amount, EUR, paid).',
	'captcha/challenge/+server.ts': 'ALTCHA issuance must precede any session by definition.',
	'search/+server.ts': 'Searches published content only. Rate-limited and CDN-cacheable.',
	'search-index/[locale]/+server.ts': 'Prerendered static index of public titles.',
	'voice-assistance/[locale]/+server.ts':
		'Prerendered static Voice Assistance dialog per locale: public words and markup drawn in the build, no data access, no parameters beyond the closed locale list.',
	'showcases/check-username/+server.ts': 'Fixed word list, no database access.',
	'device-sign-in/+server.ts':
		'Requesting side of a device sign-in: anonymous by definition (this browser has no session yet). Start shows a short-lived single-use code and binds the request to this browser by an HttpOnly secret cookie; status and cancel answer only for the browser holding that cookie. Refused for a browser that is already signed in; IP-rate-limited; open requests capped site-wide.',
	'device-sign-in/session/+server.ts':
		"Redeems a device sign-in into a new, independently revocable session, only for the browser holding the request's secret cookie, only after the signed-in account entered the code and approved, atomically and once; never for a browser that is already signed in. Step-up freshness is withdrawn on issue. IP-rate-limited.",
	'showcases/cross-device/state/+server.ts':
		"Cross-device demo state: answers signed-out without a demo session; with one, lists only that demo account's sessions and passkeys. Demo data only, never a v10r session or account: it reads and writes only the showcase.cross_device_* tables, keyed to the isolated demo session cookie (requireDemoSession) or the single-use receiver cookie. IP-rate-limited.",
	'showcases/cross-device/account/+server.ts':
		'Starts or ends an isolated cross-device demo account (no personal data, 2-hour expiry, global live-account cap, IP-rate-limited before any write); never a v10r session or account: it reads and writes only the showcase.cross_device_* tables, keyed to the isolated demo session cookie (requireDemoSession) or the single-use receiver cookie.',
	'showcases/cross-device/sessions/[id]/+server.ts':
		"Revokes a sibling session of the caller's own demo account only (requireDemoSession; the account id is part of the guarded UPDATE). never a v10r session or account: it reads and writes only the showcase.cross_device_* tables, keyed to the isolated demo session cookie (requireDemoSession) or the single-use receiver cookie.",
	'showcases/cross-device/passkeys/registration/+server.ts':
		"Demo passkey registration for the caller's own demo account (requireDemoSession), single-use challenges, demo relying-party id distinct from the site's. never a v10r session or account: it reads and writes only the showcase.cross_device_* tables, keyed to the isolated demo session cookie (requireDemoSession) or the single-use receiver cookie.",
	'showcases/cross-device/passkeys/authentication/+server.ts':
		'Demo passkey sign-in: anonymous by definition (it creates the session); single-use challenge, WebAuthn verification, IP-rate-limited. never a v10r session or account: it reads and writes only the showcase.cross_device_* tables, keyed to the isolated demo session cookie (requireDemoSession) or the single-use receiver cookie.',
	'showcases/cross-device/transfers/+server.ts':
		"Starts a session transfer from the caller's own demo session (requireDemoSession); the QR carries a single-use, 3-minute handle stored only as a digest. never a v10r session or account: it reads and writes only the showcase.cross_device_* tables, keyed to the isolated demo session cookie (requireDemoSession) or the single-use receiver cookie.",
	'showcases/cross-device/transfers/[id]/+server.ts':
		'Status, approval and cancel of a transfer, only by the initiating demo session (requireDemoSession; the session id is part of every guarded query); approval needs the six-digit code shown on the phone and wrong codes are capped. never a v10r session or account: it reads and writes only the showcase.cross_device_* tables, keyed to the isolated demo session cookie (requireDemoSession) or the single-use receiver cookie.',
	'showcases/cross-device/receiver/+server.ts':
		'Phone side of a session transfer: anonymous by definition (the phone has no session yet). Claiming grants nothing but a receiver cookie bound to this browser; atomic single claim, IP-rate-limited. never a v10r session or account: it reads and writes only the showcase.cross_device_* tables, keyed to the isolated demo session cookie (requireDemoSession) or the single-use receiver cookie.',
	'showcases/cross-device/receiver/session/+server.ts':
		'Redeems an approved transfer into a new demo session, only for the browser holding the receiver cookie, only with the phone’s explicit consent naming the account and any session it replaces, atomically and once. never a v10r session or account: it reads and writes only the showcase.cross_device_* tables, keyed to the isolated demo session cookie (requireDemoSession) or the single-use receiver cookie.',
	'showcases/asset-production/+server.ts':
		'Anonymous showcase: per-IP rate limit before any work, a 4 KiB body cap, a bounded budget and deadline; reads and writes no stored data.',
	'showcases/velocity/+server.ts':
		'Runs one Velocity measurement — in-process arithmetic, setTimeout sleeps and the #lib/server/cache modules. No database, no user data, no caller-supplied key reaches a store: the measurement id is checked against a closed list. IP-rate-limited BEFORE the sleeps so the deliberate latency cannot amplify function-time cost.',
	'name-check/+server.ts':
		"Anonymous by design: a public brand-name pre-screen. IP-rate-limited BEFORE any upstream call; each external source has a daily quota, a breaker and a deadline. The one table read is the administrator's source connections (opened server-side, never returned); nothing is written but a cache keyed by a sha256 of the normalised name; no user data.",
	'analytics/journey/+server.ts': 'sendBeacon ingest; cannot set headers. Origin-checked, consent-gated, rate-limited.',
	'analytics/journey/collect/+server.ts':
		'Same beacon contract as its parent (consent-gated for signed-in users too), plus an allowlist and a limiter.',
	'analytics/journey/confirm/+server.ts':
		'Human-confirmation ping (sendBeacon; cannot set headers), answered only at the analytics consent tier. Constant payload, no identifier read or written client-side; Origin-checked, HMAC-nonce-validated, rate-limited; only ever sets human_confirmed_at on the consented session.',
	'analytics/journey/landing/+server.ts':
		'Pageview of a page served as a file (sendBeacon; cannot set headers), answered only at the analytics consent tier. The page is read from the Referer header; Origin-checked, bot-filtered, rate-limited; writes what the pageview hook writes for a rendered page.',
	'analytics/stream/+server.ts': 'Synthetic demo data only; connection-capped.',
	'blog/assets/[id]/image/+server.ts': 'Public image proxy. Resolves only assets attached to published posts.',
	'blog/media/[...path]/+server.ts':
		'Storage-key proxy for content:push markdown. Same published-only resolution as the by-id proxy.',
	'style/pick/+server.ts':
		"Writes only the caller's own v10r_style cookie. The custom-palette (CP_) branch checks session and ownership inline.",
	'style/roll/+server.ts':
		"Randomises the caller's own style cookie. Rate-limited; DB persistence is best-effort for signed-in users only.",
	'mcp/admin/+server.ts':
		'GET only. Streamable HTTP makes the SSE channel optional and this one is unconditionally 405 — no auth, no tool metadata, no body — so bearer guessing has no path outside the rate-limited POST. The POST is bearer-guarded.',
	'mcp/private/+server.ts':
		'GET only. Same 405-without-body contract as mcp/admin: no auth, no tool metadata, so bearer guessing has no path outside the rate-limited POST, which is guarded by MCP_PRIVATE_TOKEN.',
	'tribe/critiques/+server.ts':
		"GET only. One bounded page of visible critiques about a seed that a registered seed type admits; limited per address in process memory before any query. Reads locals.user?.id solely to add the caller's own critique, also when it is hidden; no account id is returned.",
	'tribe/+server.ts':
		'What a tribe shows when opened: stored counts and one page of posts, for a seed the app admits. Anyone may read; a session adds only its own membership, follow, stars and vote. The words of a hidden or removed post reach nobody but their author. Never writes; read-limited per client and instance.',
	'tribe/counts/+server.ts':
		'Member and post counts of at most 50 seeds, the same for every reader and CDN-cacheable. No names, no words, no session read; never writes; read-limited per client and instance.',
	'tribe/posts/+server.ts':
		'GET only; the POST is session-guarded. One page of posts of an admitted seed, with the author’s display name and no account id. The words of a hidden or removed post reach nobody but their author. Never writes; read-limited per client and instance.',
	'blog/posts/[id]/comments/+server.ts':
		"GET only; the POST is session-guarded. Lists non-deleted, status='visible' comments, and reads locals.user?.id solely to surface the caller's own pending ones. It does not verify the post is published, so visible comments on a draft are readable by post id — narrow, but real.",
};

/**
 * Form actions and non-`/api` endpoints that are public on purpose. Keys are
 * relative to `src/routes`.
 *
 * Most are showcase demos, and "it's a demo" is deliberately NOT accepted as a
 * reason on its own — a public demo writing to a shared backing store is how
 * an arbitrary-object read reaches it. Each entry says what the surface can
 * actually reach.
 */
const PUBLIC_SURFACES: Record<string, string> = {
	'.well-known/oauth-authorization-server/api/auth/+server.ts':
		'RFC 8414 authorization server metadata. Public by definition (a client reads it before it has any credential); static JSON derived from configuration — endpoint URLs, scopes, methods — no user data, no database.',
	'.well-known/oauth-protected-resource/api/mcp/3d/+server.ts':
		'RFC 9728 protected resource metadata for MCP 3D. Public by definition (the 401 challenge points clients here); static JSON — resource URL, authorization server, scope — no user data, no database.',
	'.well-known/oauth-protected-resource/api/mcp/v10r-lab/+server.ts':
		'RFC 9728 protected resource metadata for v10r Lab. Public by definition (the 401 challenge points clients here); static JSON — resource URL, authorization server, scope — no user data, no database. The endpoint it describes also requires the owner.',
	'.well-known/oauth-protected-resource/api/mcp/patterns/+server.ts':
		'RFC 9728 protected resource metadata for the authorized Pattern MCP. Public by definition (the 401 challenge points clients here); static JSON — resource URL, authorization server, scope — no user data, no database. 404 unless MCP_PATTERNS_SURFACE is on.',
	'(dev)/keyboard-diagnostics/log/+server.ts':
		'Log sink for the on-device keyboard diagnostics page. `(dev)` routes 404 in production (devRouteGuard), and the handler only echoes the request body to the dev server stdout — nothing is stored, read back, or acted on.',

	'.well-known/ai-catalog.json/+server.ts':
		'AI Catalog (Agent-Card project draft) linking the experiences MCP Server Card: static JSON from constants and the request origin. No data access.',
	'.well-known/agent-card.json/+server.ts':
		'A2A Agent Card: a static description of the public review agent at /api/a2a, built from constants and the request origin. No data access.',
	'.well-known/agent-skills/index.json/+server.ts':
		'Agent Skills discovery index: the generated agent skills from the static pattern registry, the same content as the public skills/ tree. No data access.',
	'.well-known/agent-skills/[archive]/+server.ts':
		'One agent skill archive listed in the discovery index, built from the static pattern registry; unknown names are 404. No data access.',
	'[[locale=locale]]/(public)/blog/feed.xml/+server.ts':
		'Public RSS feed. Reads listPublishedPostsForFeed, so drafts are unreachable by construction.',
	'[[locale=locale]]/manifest.webmanifest/+server.ts':
		'PWA manifest, prerendered once per language from constants and messages. No data access.',
	'[[locale=locale]]/(public)/datenschutz/+server.ts':
		'Permanent redirect from the old privacy-policy URL to /privacy. No data access; the target is derived from the request path only.',
	'[[locale=locale]]/(public)/workflows/[slug]/[download]/+server.ts':
		'Public example-folder zip for a workflow tutorial. Built only from files bundled at build time under content/workflows for catalog slugs; no data access, no user input reaches a path.',
	'llms.txt/+server.ts':
		'Agent-facing URL map built from the published docs manifest only — blocked and draft docs are unreachable because it never touches the raw glob. Same published-only resolution as the sitemap.',
	'llms/[area].txt/+server.ts':
		'One area of the agent-facing URL map, from the same published manifest; an unknown area is 404. No data access.',
	'robots.txt/+server.ts': 'Static, environment-aware robots policy. No data access.',
	'sitemap-blog.xml/+server.ts': 'Public URL index of the blog over published posts only, same resolution as the feed.',
	'sitemap-pages.xml/+server.ts':
		'Public URL index of the pages the build writes, from the static catalogs. No data access.',
	'sitemap.xml/+server.ts': 'Sitemap index naming the two public sitemaps, from constants. No data access.',

	'api/consent/+page.server.ts':
		'Records a consent grant or withdrawal for an anonymous visitor. Requiring a session would be incoherent — the point is that the subject is not identified — and it writes only the time and the tiers, no visitor key.',

	'[[locale=locale]]/(public)/showcases/analytics/my-data/+page.server.ts':
		"Access and erasure for a visitor without an account. The credential is the random analytics session cookie the browser holds; only that session's rows are read or deleted, never rows matched by address. IP-rate-limited before any DB round-trip.",

	'[[locale=locale]]/pair/[code]/+page.server.ts':
		'Phone-side claim of a single-use admin pairing code — the phone has no session by definition, so the code itself is the credential (8^6 keyspace, 10-min TTL, 5-attempt cap, atomic claim). The POST action is IP-rate-limited before any DB round-trip; the load is read-only format validation.',

	'[[locale=locale]]/auth/recovery/+page.server.ts':
		'Sign-in with a recovery code: the person has no session by definition, and the 100-bit single-use code is the credential. IP-rate-limited before any DB round-trip; wrong, used, unknown and banned get one answer. The load names only the account of the session it is asked with.',

	'[[locale=locale]]/(public)/feedback/+page.server.ts':
		'Anonymous feedback submission — requiring a session would defeat the purpose. Rate-limited per /64, and it writes only to the feedback table. It reads locals.user solely to prefill the contact email for signed-in visitors, which is not a check.',

	'[[locale=locale]]/(public)/showcases/forms/basics/contact/+page.server.ts':
		'Validation demo. Superforms parses and returns; nothing is persisted and no message is sent.',
	'[[locale=locale]]/(public)/showcases/forms/basics/settings/+page.server.ts':
		'Validation demo over an in-memory object. No database, no cookie, no effect outliving the response.',
	'[[locale=locale]]/(public)/showcases/forms/validation/server/+page.server.ts':
		'Demonstrates server-side validation failure shapes. Returns fail() with issues; writes nothing.',
	'[[locale=locale]]/(public)/showcases/forms/validation/async/+page.server.ts':
		'Demonstrates an async validator with an artificial delay. No persistence and no external call.',
	'[[locale=locale]]/(public)/showcases/forms/validation/realtime/+page.server.ts':
		'Mirrors the client-side realtime validator on the server. Pure validation, no writes.',
	'[[locale=locale]]/(public)/showcases/forms/patterns/dependent/+page.server.ts':
		'Dependent-field demo over a static option table. No writes and no user data.',
	'[[locale=locale]]/(public)/showcases/forms/patterns/dynamic/+page.server.ts':
		'Dynamic add/remove rows demo. State lives in the form payload only; nothing is stored.',
	'[[locale=locale]]/(public)/showcases/forms/patterns/wizard/+page.server.ts':
		'Multi-step wizard demo. Step state round-trips through the form; no server-side session is created.',
	'[[locale=locale]]/(public)/showcases/forms/advanced/edit/+page.server.ts':
		'Edit-form demo over a fixture record. Returns the mutated shape without persisting it.',
	'[[locale=locale]]/(public)/showcases/forms/advanced/confirm/+page.server.ts':
		'Confirmation-dialog demo. The destructive action is simulated and touches no store.',
	'[[locale=locale]]/(public)/showcases/forms/advanced/reset/+page.server.ts':
		'Form-reset demo. Returns a fresh default form; writes nothing anywhere.',
	'[[locale=locale]]/(public)/showcases/forms/advanced/draft/+page.server.ts':
		'Draft-recovery demo. Validates and echoes a success message; nothing is sent or stored server-side.',

	'[[locale=locale]]/(public)/showcases/cycle/api/+page.server.ts':
		'Illustrates the request/response cycle by echoing timing back to the page. No persistence.',
	'[[locale=locale]]/(public)/showcases/cycle/form/+page.server.ts':
		'Illustrates progressive enhancement with and without JS. Echoes the submission; stores nothing.',
	'[[locale=locale]]/(public)/showcases/cycle/ai/+page.server.ts':
		'Request-cycle trace demo. Reads locals.user only to label the trace, falling back to "anonymous"; the AI call it drives is budget-guarded downstream.',

	'[[locale=locale]]/(public)/showcases/analytics/overview/+page.server.ts':
		'Reads aggregate analytics counters that are public by design. The one mutating action, reseed, TRUNCATEs the analytics tables and rejects non-admins inline with isAdmin(locals.user) outside dev.',

	'[[locale=locale]]/(public)/showcases/db/cache/connection/+page.server.ts':
		'Pings Redis and reports reachability. Reads server-chosen diagnostic keys only.',
	'[[locale=locale]]/(public)/showcases/db/cache/ephemeral/+page.server.ts':
		'TTL and rate-limit demo. Keys are namespaced under the showcase prefix, and the limiter bucket is the caller own /64 rather than a value taken from the form.',
	'[[locale=locale]]/(public)/showcases/db/cache/patterns/+page.server.ts':
		'Cache-aside and write-through demos, confined to the showcase key namespace.',

	'[[locale=locale]]/(public)/showcases/db/graph/connection/+page.server.ts':
		'Reports Neo4j reachability with a fixed probe query. Takes no caller-supplied Cypher.',
	'[[locale=locale]]/(public)/showcases/db/relational/connection/+page.server.ts':
		'Reports Postgres reachability with a fixed probe. No caller-supplied SQL.',
	'[[locale=locale]]/(public)/showcases/db/relational/types/+page.server.ts':
		'Round-trips Postgres column types through a dedicated showcase table. No other schema is reachable.',
	'[[locale=locale]]/(public)/showcases/db/relational/mutability/+page.server.ts':
		'Insert/update/delete demo confined to the showcase table, which the reseed action rebuilds.',
	'[[locale=locale]]/(public)/showcases/db/graph/model/+page.server.ts':
		'Read-only graph model viewer. The one mutating action, reseed, rejects non-admins inline with isAdmin(locals.user); everything else runs fixed read queries.',
	'[[locale=locale]]/(public)/showcases/db/graph/traversal/+page.server.ts':
		'browse, shortestPath and recommend run parameterised read-only traversals and are public by design. Only repl accepts arbitrary Cypher, and it rejects non-admins inline with isAdmin(locals.user).',

	'[[locale=locale]]/(public)/showcases/db/storage/connection/+page.server.ts':
		'Reports R2 reachability and counts objects under the public showcase prefix only.',
	'[[locale=locale]]/(public)/showcases/db/storage/objects/+page.server.ts':
		'Anonymous upload and listing demo. Every key path goes through assertShowcaseKey, which pins the public showcase namespace and refuses the private per-user prefixes sharing it.',
	'[[locale=locale]]/(public)/showcases/db/storage/transfer/+page.server.ts':
		'Presigned-URL and ranged-read demo. Keys go through assertShowcaseKey; the TTL and the byte range are both clamped server-side.',

	'[[locale=locale]]/(public)/showcases/external-service/+page.server.ts':
		'Anonymous form actions (check, evaluate, drill) behind the honeypot and an IP limiter. The form names a target, scenario or drill from closed lists; the server owns every URL, credential and request body. Calls a separately deployed demo service that holds no data — nothing is stored, no user data is read.',

	'[[locale=locale]]/(public)/showcases/name-check/+page.server.ts':
		"Anonymous form action running the same checkName() as /api/name-check: honeypot, then IP limiter, then a fan-out to external registries under per-source quotas and deadlines. Reads only the administrator's source connections, stores nothing but hashed-name cache keys, no user data.",
};

const METHOD_RE = /^export\s+(?:const|async\s+function|function)\s+(GET|POST|PUT|PATCH|DELETE)\b/gm;

/**
 * Import statements, including multi-line ones. Stripped from the preamble
 * before it is carried.
 *
 * Every file imports the guard it uses, so without the strip
 * `import { guardApiUser }` would sit in the preamble of an unguarded `DELETE`
 * and classify it `session` — the "guarded GET vouches for its unguarded
 * neighbour" blindness the per-method split exists to close. An import is
 * evidence of nothing being called.
 */
const IMPORT_STATEMENT_RE = /^import\b[^;]*;/gm;

/**
 * Split a `+server.ts` into one unit per exported HTTP method, each prefixed
 * with the module preamble (imports removed).
 *
 * Carrying the rest of the preamble is deliberate: a guard reached through a
 * helper defined at module scope is normal, and flagging it would be a false
 * positive. What this does catch is the real failure — one handler consulting a
 * guard while its neighbour in the same file consults nothing.
 */
function methodUnits(source: string): Array<{ method: string; source: string }> {
	const matches = [...source.matchAll(METHOD_RE)];
	if (matches.length === 0) return [{ method: '(module)', source }];
	const preamble = source.slice(0, matches[0].index).replace(IMPORT_STATEMENT_RE, '');
	return matches.map((match, index) => {
		const start = match.index;
		const end = index + 1 < matches.length ? matches[index + 1].index : source.length;
		return { method: match[1], source: preamble + source.slice(start, end) };
	});
}

function classify(source: string): string | null {
	for (const { scheme, re } of GUARD_PATTERNS) {
		if (re.test(source)) return scheme;
	}
	return null;
}

function normalize(relative: string): string {
	return relative.split('\\').join('/');
}

function filesUnder(dir: string, predicate: (relative: string) => boolean): string[] {
	return (readdirSync(dir, { recursive: true }) as string[]).map(normalize).filter(predicate);
}

function apiEndpoints(): string[] {
	return filesUnder(API_DIR, (relative) => relative.endsWith('+server.ts'));
}

/**
 * Everything the original scan could not see: form actions anywhere under
 * `src/routes` (including inside `api/`), plus endpoints outside `api/`.
 */
function otherSurfaces(): string[] {
	return filesUnder(ROUTES_DIR, (relative) => {
		if (relative.endsWith('+page.server.ts')) {
			return /^export const actions/m.test(readFileSync(join(ROUTES_DIR, relative), 'utf8'));
		}
		return relative.endsWith('+server.ts') && !relative.startsWith('api/');
	});
}

function unguardedMethods(root: string, relative: string): string[] {
	const source = readFileSync(join(root, relative), 'utf8');
	if (relative.endsWith('+page.server.ts')) return classify(source) ? [] : ['(actions)'];
	return methodUnits(source)
		.filter((unit) => classify(unit.source) === null)
		.map((unit) => unit.method);
}

function auditScan(root: string, files: string[], allowlist: Record<string, string>): string[] {
	const unclassified: string[] = [];
	for (const relative of files) {
		const unguarded = unguardedMethods(root, relative);
		if (unguarded.length === 0) continue;
		if (allowlist[relative]) continue;
		unclassified.push(`${relative} [${unguarded.join(', ')}]`);
	}
	return unclassified;
}

/**
 * Schemes that gate a WHOLE surface. `inline-session` and `namespace-guard` are
 * deliberately excluded: both are branch-level.
 *
 * `style/pick` is the case that makes this necessary. It is a public endpoint —
 * anyone may set their own style cookie — but its custom-palette branch rejects
 * with `if (!locals.user)`. That is a real check on one path, and it is exactly
 * what the allowlist entry already says. Treating it as whole-surface coverage
 * would delete the note explaining why the OTHER path is public, and replace it
 * with coverage nobody enforces.
 */
const SURFACE_LEVEL_SCHEMES = GUARD_PATTERNS.filter(
	({ scheme }) => scheme !== 'inline-session' && scheme !== 'namespace-guard',
);

function hasSurfaceLevelGuard(source: string): boolean {
	return SURFACE_LEVEL_SCHEMES.some(({ re }) => re.test(source));
}

/**
 * Methods carrying no whole-surface guard. An allowlist entry exists to explain
 * these, so it is stale exactly when there are none left.
 *
 * Asked per method, not per file. Two endpoints — the admin MCP surface and the
 * blog comment list — pair a guarded POST with a deliberately public GET. Asking
 * the question of the whole file would see the POST's guard, call the entry
 * stale, and demand deletion of the note explaining why the GET is public.
 */
function methodsWithoutSurfaceGuard(root: string, relative: string): string[] {
	const source = readFileSync(join(root, relative), 'utf8');
	if (relative.endsWith('+page.server.ts')) return hasSurfaceLevelGuard(source) ? [] : ['(actions)'];
	return methodUnits(source)
		.filter((unit) => !hasSurfaceLevelGuard(unit.source))
		.map((unit) => unit.method);
}

function auditAllowlist(root: string, files: string[], allowlist: Record<string, string>): string[] {
	const present = new Set(files);
	const stale: string[] = [];
	for (const relative of Object.keys(allowlist)) {
		if (!present.has(relative)) {
			stale.push(`${relative} (no such surface — delete the entry)`);
			continue;
		}
		if (methodsWithoutSurfaceGuard(root, relative).length === 0) {
			stale.push(`${relative} (every method now carries a whole-surface guard — delete the entry)`);
		}
	}
	return stale;
}

describe('authz coverage — /api endpoints', () => {
	const files = apiEndpoints();

	it('finds the endpoint tree (guards against a silently empty scan)', () => {
		expect(files.length).toBeGreaterThan(50);
	});

	it('every endpoint method is either guarded or allowlisted with a reason', () => {
		const unclassified = auditScan(API_DIR, files, PUBLIC_ENDPOINTS);
		expect(
			unclassified,
			`Unclassified endpoint method(s). Add a guard, or an allowlist entry in this file explaining why it is public:\n  ${unclassified.join('\n  ')}`,
		).toEqual([]);
	});

	it('every allowlist entry still exists and is still unguarded', () => {
		const stale = auditAllowlist(API_DIR, files, PUBLIC_ENDPOINTS);
		expect(stale, `Stale allowlist entries:\n  ${stale.join('\n  ')}`).toEqual([]);
	});
});

describe('authz coverage — agent protocol doors', () => {
	/**
	 * An agent protocol endpoint is the easiest surface to ship public by mistake: its peers
	 * (A2A, the public MCP door) are public on purpose and sit in the allowlist above. The
	 * AG-UI door runs the deskbot's mutating turn, so it must carry the AI routes' own guard —
	 * session, rate limit, daily budget — and never an allowlist entry.
	 */
	it('the AG-UI endpoint is guarded by the AI routes’ guard, not allowlisted', () => {
		const relative = 'ai/ag-ui/deskbot/+server.ts';
		expect(apiEndpoints()).toContain(relative);
		expect(PUBLIC_ENDPOINTS[relative]).toBeUndefined();
		const units = methodUnits(readFileSync(join(API_DIR, relative), 'utf8'));
		expect(units.map((unit) => [unit.method, classify(unit.source)])).toEqual([['POST', 'ai']]);
	});
});

describe('authz coverage — form actions and non-/api endpoints', () => {
	const files = otherSurfaces();

	it('finds the surfaces the /api scan cannot see', () => {
		// A regression that empties the scan would otherwise make every assertion
		// below pass by having nothing to check.
		expect(files.filter((file) => file.endsWith('+page.server.ts')).length).toBeGreaterThan(40);
		expect(files.filter((file) => file.endsWith('+server.ts')).length).toBeGreaterThan(5);
	});

	it('includes a +page.server.ts that lives inside src/routes/api', () => {
		// The /api scan matches only +server.ts, so this one file sat inside the
		// scanned tree and was still unseen.
		expect(files).toContain('api/consent/+page.server.ts');
	});

	it('every form action and non-/api endpoint is guarded or allowlisted with a reason', () => {
		const unclassified = auditScan(ROUTES_DIR, files, PUBLIC_SURFACES);
		expect(
			unclassified,
			`Unclassified surface(s). Add a guard, or an allowlist entry in this file explaining why it is public:\n  ${unclassified.join('\n  ')}`,
		).toEqual([]);
	});

	it('every allowlist entry still exists and is still unguarded', () => {
		const stale = auditAllowlist(ROUTES_DIR, files, PUBLIC_SURFACES);
		expect(stale, `Stale allowlist entries:\n  ${stale.join('\n  ')}`).toEqual([]);
	});
});

describe('authz coverage — the gate itself', () => {
	it('every allowlist reason is a real sentence, not a placeholder', () => {
		for (const [relative, reason] of Object.entries({ ...PUBLIC_ENDPOINTS, ...PUBLIC_SURFACES })) {
			expect(reason.length, `${relative}: reason too short to be meaningful`).toBeGreaterThan(25);
		}
	});

	it('classifies each exported method separately', () => {
		const source = [
			"import { guardApiUser } from '#lib/server/http/guards.ts';",
			'export const GET = async ({ locals }) => guardApiUser(locals);',
			'export const DELETE = async () => dropEverything();',
		].join('\n');
		const units = methodUnits(source);
		expect(units.map((unit) => unit.method)).toEqual(['GET', 'DELETE']);
		expect(classify(units[0].source)).toBe('session');
		expect(classify(units[1].source)).toBeNull();
	});

	it('does not let an IMPORT vouch for a method that never calls the guard', () => {
		const source = [
			"import { guardApiUser } from '#lib/server/http/guards.ts';",
			'export const DELETE = async () => dropEverything();',
		].join('\n');
		expect(classify(methodUnits(source)[0].source)).toBeNull();
	});

	it('strips multi-line imports too — the formatter writes them that way', () => {
		const source = [
			'import {',
			'\tguardApiUser,',
			'\tguardApiAdmin,',
			"} from '#lib/server/http/guards.ts';",
			'export const DELETE = async () => dropEverything();',
		].join('\n');
		expect(classify(methodUnits(source)[0].source)).toBeNull();
	});

	it('lets a module-scope guard vouch for every method in its file', () => {
		const source = [
			'function readKey(key) { assertShowcaseKey(key); }',
			'export const GET = async () => read();',
			'export const POST = async () => write();',
		].join('\n');
		expect(methodUnits(source).every((unit) => classify(unit.source) === 'namespace-guard')).toBe(true);
	});

	it('recognises the namespace-guard scheme whose absence let SEC-N01 ship', () => {
		expect(classify('const detail = await getObjectDetail(key);')).toBeNull();
		expect(classify('assertShowcaseKey(key);\nconst detail = await getObjectDetail(key);')).toBe('namespace-guard');
	});
});

/** `credential` is a bearer secret, access token or pairing cookie: no session stands in for it. */
type Role = 'signed-in' | 'blog-author' | 'admin' | 'credential';
type Caller = 'anonymous' | 'member' | 'blog-author' | 'admin';

interface ProtectedHandler {
	name: string;
	method: string;
	role: Role;
	run: (event: RequestEvent) => unknown;
}

const LOCALE_ROOT = '[[locale=locale]]';
const ADMIN_AREAS = [`${LOCALE_ROOT}/admin/`, 'api/admin/'];
const PRIVATE_PAGES = [`${LOCALE_ROOT}/account/`, ...ADMIN_AREAS];
const BLOG_AUTHORING = 'api/blog/';
const CREDENTIAL_AREAS = ['api/cron/', 'api/mcp/', 'api/webhooks/', 'api/pair/'];

/** Handlers whose required role is not the one their location implies. */
const ROLE_EXCEPTIONS: Record<string, Role> = {
	[`${LOCALE_ROOT}/(public)/showcases/analytics/overview/+page.server.ts ?/reseed`]: 'admin',
	[`${LOCALE_ROOT}/(public)/showcases/db/graph/model/+page.server.ts ?/reseed`]: 'admin',
	[`${LOCALE_ROOT}/(public)/showcases/db/graph/traversal/+page.server.ts ?/repl`]: 'admin',
	'api/blog/posts/[id]/comments/+server.ts POST': 'signed-in',
	'api/tribe/posts/+server.ts POST': 'signed-in',
	'api/blog/comments/[id]/+server.ts PATCH': 'signed-in',
	'api/blog/comments/[id]/+server.ts DELETE': 'signed-in',
	'api/blog/comments/[id]/hide/+server.ts POST': 'admin',
	'api/blog/comments/[id]/remove/+server.ts POST': 'admin',
	'api/blog/comments/[id]/unhide/+server.ts POST': 'admin',
};

/** Loads in a private area that answer without a refusal and hold no data: an empty list, two redirects to a guarded page. */
const DATA_FREE_LOADS = new Set([
	`${LOCALE_ROOT}/account/notifications/+page.server.ts load`,
	`${LOCALE_ROOT}/admin/analytics/+page.server.ts load`,
	`${LOCALE_ROOT}/admin/db/+page.server.ts load`,
]);

const PERMITTED: Record<Role, readonly Caller[]> = {
	'signed-in': ['member', 'blog-author', 'admin'],
	'blog-author': ['blog-author', 'admin'],
	admin: ['admin'],
	credential: [],
};

/** An effect is recorded and never answers, so a handler that reaches one stops there. */
const effects = vi.hoisted(() => {
	const unanswered: unknown = new Proxy(() => {}, {
		get: (_target, property) => (property === 'then' ? () => {} : unanswered),
		apply: () => unanswered,
	});
	return {
		reached: [] as string[],
		onReach: () => {},
		record(name: string): unknown {
			this.reached.push(name);
			this.onReach();
			return unanswered;
		},
	};
});
vi.mock('$app/env', () => ({ dev: false, building: false, browser: false, version: 'test' }));
vi.mock('#lib/server/db/index.ts', () => ({
	db: new Proxy({}, { get: (_target, property) => effects.record(`db.${String(property)}`) }),
}));

const HANDLER_MODULES = import.meta.glob([
	'/src/routes/**/+server.ts',
	'/src/routes/**/+page.server.ts',
	'/src/routes/**/+layout.server.ts',
]);

function requiredRole(relative: string, unit: string): Role | null {
	const name = `${relative} ${unit}`;
	if (ROLE_EXCEPTIONS[name]) return ROLE_EXCEPTIONS[name];
	if (ADMIN_AREAS.some((area) => relative.startsWith(area))) return 'admin';
	if (unit === 'load') return PRIVATE_PAGES.some((area) => relative.startsWith(area)) ? 'signed-in' : null;
	const listed = relative.startsWith('api/') && relative.slice('api/'.length) in PUBLIC_ENDPOINTS;
	if (listed || relative in PUBLIC_SURFACES) return null;
	if (CREDENTIAL_AREAS.some((area) => relative.startsWith(area))) return 'credential';
	return relative.startsWith(BLOG_AUTHORING) ? 'blog-author' : 'signed-in';
}

async function protectedHandlers(): Promise<ProtectedHandler[]> {
	const handlers: ProtectedHandler[] = [];
	for (const [path, load] of Object.entries(HANDLER_MODULES)) {
		const relative = path.slice('/src/routes/'.length);
		const module = (await load()) as Record<string, unknown>;
		const units: Array<[string, string, unknown]> = [
			...['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((method): [string, string, unknown] => [
				method,
				method,
				module[method],
			]),
			['load', 'GET', module.load],
			...Object.entries(module.actions ?? {}).map(([action, run]): [string, string, unknown] => [
				`?/${action}`,
				'POST',
				run,
			]),
		];
		for (const [unit, method, run] of units) {
			const role = typeof run === 'function' ? requiredRole(relative, unit) : null;
			if (role) handlers.push({ name: `${relative} ${unit}`, method, role, run: run as ProtectedHandler['run'] });
		}
	}
	return handlers;
}

function requestFrom(caller: Caller, method: string): RequestEvent {
	const url = new URL('https://www.v10r.test/');
	const user = caller === 'anonymous' ? null : { id: `usr_${caller}`, email: `${caller}@v10r.test`, name: caller };
	return {
		url,
		params: { id: 'missing' },
		route: { id: '/' },
		request: new Request(url, method === 'GET' ? {} : { method, body: new URLSearchParams() }),
		locals: {
			user,
			session: user && { id: `ses_${caller}`, token: 'token', userId: user.id, createdAt: new Date() },
			grants: caller === 'blog-author' ? ['blog-author'] : [],
			locale: 'en',
			clientIp: '203.0.113.7',
			consentTier: 'necessary',
		},
		cookies: { get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} },
		getClientAddress: () => '203.0.113.7',
		setHeaders: () => {},
		depends: () => {},
		untrack: (read: () => unknown) => read(),
		parent: async () => ({}),
		fetch: () => effects.record('fetch'),
	} as unknown as RequestEvent;
}

const REFUSALS = new Set([303, 401, 403, 404, 405]);

async function outcome(handler: ProtectedHandler, caller: Caller): Promise<{ refused: boolean; effects: string[] }> {
	effects.reached = [];
	const stoppedAtEffect = new Promise<null>((resolve) => {
		effects.onReach = () => resolve(null);
	});
	const answered = Promise.resolve()
		.then(() => handler.run(requestFrom(caller, handler.method)))
		.catch((thrown: unknown) => (thrown instanceof Error ? null : thrown));
	const answer = await Promise.race([answered, stoppedAtEffect]);
	const status = (answer as { status?: unknown } | null | undefined)?.status;
	return { refused: typeof status === 'number' && REFUSALS.has(status), effects: [...effects.reached] };
}

describe('authz boundary — every protected handler, run by a caller without the right', () => {
	let handlers: ProtectedHandler[];

	beforeAll(async () => {
		vi.stubEnv('ADMIN_USER_ID', 'usr_admin');
		vi.stubEnv('ENCRYPTION_KEY', 'fa'.repeat(32));
		vi.stubEnv('BETTER_AUTH_URL', 'https://www.v10r.test');
		vi.stubEnv('TELEGRAM_BOT_TOKEN', 'synthetic');
		vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', 'synthetic');
		for (const provider of ['GITHUB', 'GOOGLE']) {
			vi.stubEnv(`${provider}_CLIENT_ID`, 'test');
			vi.stubEnv(`${provider}_CLIENT_SECRET`, 'test');
		}
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		handlers = await protectedHandlers();
		return () => {
			vi.unstubAllEnvs();
			vi.restoreAllMocks();
		};
	}, 600_000);

	it('runs handlers of every role, and every exception names one', () => {
		const names = new Set(handlers.map(({ name }) => name));
		expect(handlers.length).toBeGreaterThan(200);
		for (const role of Object.keys(PERMITTED)) {
			expect(handlers.filter((handler) => handler.role === role).length, role).toBeGreaterThan(5);
		}
		expect([...Object.keys(ROLE_EXCEPTIONS), ...DATA_FREE_LOADS].filter((name) => !names.has(name))).toEqual([]);
	});

	it.each([
		'anonymous',
		'member',
		'blog-author',
		'admin',
	] as const)('refuses %s, before any effect, wherever the role is not enough', async (caller) => {
		const admitted: string[] = [];
		for (const handler of handlers) {
			if (PERMITTED[handler.role].includes(caller)) continue;
			const { refused, effects: reached } = await outcome(handler, caller);
			const answered = !refused && !DATA_FREE_LOADS.has(handler.name);
			if (answered || reached.length > 0) admitted.push(`${handler.name} (${reached.join(', ') || 'no refusal'})`);
		}
		expect(admitted).toEqual([]);
	}, 120_000);

	it('lets a caller with the right past the guard, so the refusals above are about the role', async () => {
		const permitted = handlers.filter(({ role }) => PERMITTED[role].length > 0);
		const stopped: string[] = [];
		for (const handler of permitted) {
			const { refused } = await outcome(handler, PERMITTED[handler.role][0]);
			if (refused) stopped.push(handler.name);
		}
		expect(stopped.length, stopped.join('\n')).toBeLessThan(permitted.length / 10);
	}, 120_000);
});
