import type { PageServerLoad } from './$types';

interface DataRow {
	field: string;
	type: string;
	example?: string;
	note?: string;
}

interface DataCategory {
	id: string;
	icon: string;
	title: string;
	when: string;
	basis: { article: string; label: string };
	rows: DataRow[];
	notes?: string[];
}

const categories: DataCategory[] = [
	{
		id: 'pre-consent',
		icon: 'i-lucide-globe',
		title: 'Pre-consent visit (default)',
		when: 'Every public page the server renders, before you accept analytics on the cookie banner.',
		basis: { article: 'Art. 6(1)(f)', label: 'Legitimate interest' },
		rows: [
			{
				field: 'page counter',
				type: 'route × UTC day × country',
				example: '/showcases · 2026-05-01 · DE',
				note: 'Incremented when the server renders a page. No IP address, no browser identifier, no hash: a count, not a record.',
			},
			{
				field: 'country',
				type: 'iso-2 (coarse)',
				example: 'DE',
				note: 'From CDN edge headers; never the city or region.',
			},
		],
		notes: [
			'Pre-consent counting exists so the site knows which pages are read — that is the legitimate interest. Nothing is stored per visitor.',
			'No script sends anything for statistics before consent, and pages served as files are not counted at all.',
			'Bots are counted in their own lane, by kind, page and status, without any identifier.',
			'Recipient: Vercel Inc. hosts the site (Art. 28 processor, EU SCCs), so every request technically passes through its infrastructure. Vercel Web Analytics — a separate, third-party measurement — is only loaded after analytics consent.',
		],
	},
	{
		id: 'consented',
		icon: 'i-lucide-check-circle',
		title: 'After "Accept all" or "Customize → Analytics"',
		when: 'Only after you actively grant analytics consent via the cookie banner.',
		basis: { article: 'Art. 6(1)(a)', label: 'Consent' },
		rows: [
			{
				field: 'visitor_id',
				type: 'hmac-sha256(key of the UTC day, ip + user-agent)',
				example: 'v2_a3f29c81d6e4b5f08c1d7e2b4a690f35',
				note: 'Pseudonymous, not anonymous, and only for one day: the key changes every UTC day and its salt is deleted after it, so rows of different days are not linked and a past day’s rows match no address. Raw IP is never written to the database.',
			},
			{ field: 'path', type: 'string', example: '/showcases', note: 'Pathname only. Query strings are dropped.' },
			{ field: 'timestamp', type: 'timestamptz', example: '2026-05-01 14:21:08+00' },
			{
				field: 'ip_class',
				type: 'enum (datacenter / icloud_relay / unknown)',
				note: 'Your connection IP is checked once against published cloud and iCloud-Relay ranges at write time; only the class is stored, never the address.',
			},
			{ field: 'device', type: 'enum', example: 'desktop / mobile / tablet' },
			{ field: 'browser', type: 'string', example: 'Chrome 130' },
			{
				field: 'referrer',
				type: 'origin only',
				example: 'https://news.ycombinator.com',
				note: 'Scheme + host only — a full referring URL can carry a sign-in token in its query string.',
			},
			{
				field: 'session_id',
				type: 'cookie _v10r_sid',
				example: 's_b9a72c0f',
				note: 'Lets us reconstruct the page-by-page journey.',
			},
			{
				field: 'confirmation ping',
				type: 'constant payload',
				note: 'One POST per page load proving the page ran JavaScript. It reads nothing from your device and is sent only with consent.',
			},
			{
				field: 'journey events',
				type: 'page transitions',
				note: 'Client-side navigations, batched and sent via sendBeacon during the visit and on tab close. Deduplicated by event_id; the initial page load is never double-counted.',
			},
			{
				field: 'telemetry',
				type: 'Web Vitals, engagement, clicks, errors',
				note: 'Load times with the element concerned, active time, scroll depth, rage and dead clicks, error messages, and the name of an abandoned form field — never its content.',
			},
			{
				field: 'Vercel Web Analytics',
				type: 'third-party script',
				note: 'Injected only after analytics consent. Sends page URLs and coarse geo to Vercel Inc.; its visitor hash is discarded after 24 hours and it sets no cookies.',
			},
		],
		notes: [
			'Consent is recorded with timestamp and the tier before and after, without any key of your connection or browser — kept for 13 months as Art. 7(1) demonstrability.',
			'You can withdraw consent at any time through the banner; queued events are discarded, collection stops, and the SID cookie is cleared on the next request.',
			'Access and erasure: /showcases/analytics/my-data shows and deletes the analytics session your browser holds. Earlier sessions are not matched by address, because a shared address would hand you someone else’s rows.',
			'Signed in? Your account and desk usage is recorded under your account only with this same consent: an account is not consent.',
		],
	},
	{
		id: 'feedback',
		icon: 'i-lucide-message-square',
		title: 'Feedback you submit',
		when: 'Only when you fill in and submit the /feedback form.',
		basis: { article: 'Art. 6(1)(f)', label: 'Legitimate interest (responding)' },
		rows: [
			{ field: 'subject', type: 'string (3–120)', example: 'Bug on the chat page' },
			{ field: 'body', type: 'string (10–4000)', example: '…' },
			{ field: 'rating', type: 'smallint 1–5 (optional)' },
			{ field: 'contact_email', type: 'email (optional)', note: 'Only if you provide one for follow-up.' },
			{ field: 'page_of_origin', type: 'string', example: '/showcases/ai/chatbot' },
			{
				field: 'session_id',
				type: 'string (nullable)',
				note: 'Set only if you had analytics consent at submit time. Lets the operator see which pages you visited before the message.',
			},
		],
		notes: [
			'Honeypot + minimum-fill-time + rate limit reject obvious bots before storage.',
			'Feedback is kept until you ask to have it removed — there is no automatic expiry. Email the controller to delete a specific submission.',
		],
	},
	{
		id: 'name-check',
		icon: 'i-lucide-search-check',
		title: 'A name you check',
		when: 'Only when you submit the /showcases/name-check form or call /api/name-check.',
		basis: { article: 'Art. 6(1)(f)', label: 'Legitimate interest (answering your query)' },
		rows: [
			{
				field: 'query',
				type: 'string (2–80)',
				example: 'Velora',
				note: 'Sent to the registries below and to the web-search provider, then discarded. Never written to a database or a log line; a sha256 of the normalised name keys a cache for 24 hours (1 hour for domain rows).',
			},
			{
				field: 'territory / category',
				type: 'enum',
				example: 'de / software',
				note: 'Selects which registries are asked and how relevance is graded. Not stored.',
			},
			{
				field: 'ip bucket',
				type: 'ip:<address> (v6 masked to /64)',
				note: 'Rate-limit key only, in Redis for about two minutes (twice the 60-second window). Never joined to the query.',
			},
		],
		notes: [
			'Recipients of the name: EUIPO (EU trade mark register), GLEIF (LEI index), the RDAP servers of the domain registries for the generated variants (Verisign, PIR, Google, DENIC, …), and the configured web-search provider (Tavily or Brave). Manual-only registries receive nothing — you follow the link yourself.',
			'Honeypot + minimum-fill-time + rate limit + per-source daily quotas bound what one visitor can spend; a source that is unavailable is reported as such, never silently skipped.',
		],
	},
	{
		id: 'external-service',
		icon: 'i-lucide-server-cog',
		title: 'A call to the external service',
		when: 'Only when you press a button on /showcases/external-service.',
		basis: { article: 'Art. 6(1)(f)', label: 'Legitimate interest (abuse protection)' },
		rows: [
			{
				field: 'ip bucket',
				type: 'ip:<address> (v6 masked to /64)',
				note: 'Rate-limit key only, in Redis for about two minutes (twice the 60-second window).',
			},
		],
		notes: [
			'Recipient: Render (Frankfurt) hosts the service. It receives server-chosen sample orders from our server, never anything you typed or your IP address.',
		],
	},
	{
		id: 'auth',
		icon: 'i-lucide-key',
		title: 'Account data (if you sign in)',
		when: 'Only if you create or use an account on the protected /app surface.',
		basis: { article: 'Art. 6(1)(b)', label: 'Performance of contract' },
		rows: [
			{ field: 'email', type: 'string', note: 'Used to identify you and reach you for account events.' },
			{
				field: 'password',
				type: 'none',
				note: 'No password exists: you sign in with a passkey, a link or code by email, or another account.',
			},
			{ field: 'session_token', type: 'opaque, http-only cookie', note: 'Better Auth manages rotation and expiry.' },
			{
				field: 'audit trail',
				type: 'login / logout / password change',
				note: 'Stored to support security investigations under Art. 32.',
			},
		],
		notes: ['Account creation is optional — you can use the public site without ever signing in.'],
	},
];

export const load: PageServerLoad = () => ({ categories });
