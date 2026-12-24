import { locales } from '#lib/i18n/runtime.ts';

const RENDERED_SHOWCASES = [
	'3d/product-browser/[...class]',
	'experiences/[[experience]]',
	'ai/chatbot',
	'ai/deskbot',
	'abuse/ai-budget',
	'abuse/captcha',
	'analytics/funnels',
	'analytics/journeys',
	'analytics/my-data',
	'analytics/overview',
	'analytics/privacy',
	'cycle/*',
	'db/[group]/[page]',
	'desk/*',
	'external-service',
	'forms/[group]/[page]',
	'jobs',
	'name-check',
	'notifications/[page]',
	'privacy/retention',
	'toolkits/[page]',
	'workers',
];

export const RENDERED_ADDRESSES: readonly string[] = [
	'/auth/*',
	'/blog/*',
	'/search',
	'/feedback',
	...RENDERED_SHOWCASES.map((path) => `/showcases/${path}`),
];

export interface RenderedRequestState {
	query: readonly string[];
	cookies: readonly string[];
}

export const RENDERED_REQUEST_STATE: Readonly<Record<string, RenderedRequestState>> = {
	'/ontology': {
		query: ['perspective', 'q'],
		cookies: ['atlas-perspective'],
	},
	'/ontology/[id]': { query: ['settle'], cookies: [] },
	'/docs/pattern-library/explorer': { query: ['id', 'view', 'cond', 'q', 'kind', 'maturity', 'group'], cookies: [] },
};

export function addressPattern(address: string): RegExp {
	const source = address
		.replace(/\/(?:\[\.{3}\w+\]|\*)/g, '(?:/.*)?')
		.replace(/\/\[\[\w+\]\]/g, '(?:/[^/]+)?')
		.replace(/\/\[\w+\]/g, '/[^/]+');
	return new RegExp(`^${source}/?$`);
}

const renderedPatterns = RENDERED_ADDRESSES.map(addressPattern);
const requestStatePatterns = Object.entries(RENDERED_REQUEST_STATE).map(
	([address, state]) => [addressPattern(address), state] as const,
);

const localePrefix = new RegExp(`^/(?:${locales.join('|')})(?=/|$)`);

export function dataPreloadIsFile(url: URL, cookies = ''): boolean {
	const path = url.pathname.replace(localePrefix, '') || '/';
	const rendered = renderedPatterns.some((pattern) => pattern.test(path));
	const personal = requestStatePatterns.some(
		([pattern, state]) =>
			pattern.test(path) &&
			(state.query.some((name) => url.searchParams.has(name)) ||
				state.cookies.some((name) => `; ${cookies}`.includes(`; ${name}=`))),
	);
	return !(rendered || personal);
}

function connectionIsSlow(): boolean {
	const { connection } = navigator as Navigator & { connection?: { effectiveType?: string } };
	return /2g/.test(connection?.effectiveType ?? '');
}

function narrowPreload(event: Event): void {
	const link = (event.target as Element | null)?.closest?.('a');
	if (!link || link.closest('[data-sveltekit-preload-data]') !== document.body) return;
	const url = new URL(link instanceof SVGAElement ? link.href.baseVal : link.href, document.baseURI);
	if (url.origin !== location.origin) return;
	const file = dataPreloadIsFile(url, document.cookie);
	const slow = connectionIsSlow();
	if (file && !slow) return;
	link.setAttribute('data-sveltekit-preload-data', file ? 'tap' : 'false');
	if (!link.closest('[data-sveltekit-preload-code]'))
		link.setAttribute('data-sveltekit-preload-code', slow ? 'tap' : 'hover');
}

export function governPreloads(): () => void {
	const installed = new AbortController();
	const options = { capture: true, passive: true, signal: installed.signal };
	for (const type of ['mouseover', 'mousedown', 'touchstart']) document.addEventListener(type, narrowPreload, options);
	return () => installed.abort();
}
