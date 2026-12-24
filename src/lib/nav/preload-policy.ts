import { baseLocale, locales } from '#lib/i18n/runtime.ts';

export const RENDERED_ADDRESSES: readonly string[] = [
	'/auth/*',
	'/blog/*',
	'/search',
	'/feedback',
	'/showcases/3d/product-browser/[...class]',
	'/showcases/3d/product-browser/glyphs',
	'/showcases/experiences/[[experience]]',
	'/showcases/ai/chatbot',
	'/showcases/ai/deskbot',
	'/showcases/abuse/ai-budget',
	'/showcases/abuse/captcha',
	'/showcases/analytics/funnels',
	'/showcases/analytics/journeys',
	'/showcases/analytics/my-data',
	'/showcases/analytics/overview',
	'/showcases/analytics/privacy',
	'/showcases/cycle/*',
	'/showcases/db/cache/connection',
	'/showcases/db/cache/ephemeral',
	'/showcases/db/cache/patterns',
	'/showcases/db/graph/connection',
	'/showcases/db/graph/model',
	'/showcases/db/graph/traversal',
	'/showcases/db/relational/connection',
	'/showcases/db/relational/mutability',
	'/showcases/db/relational/types',
	'/showcases/db/storage/connection',
	'/showcases/db/storage/objects',
	'/showcases/db/storage/transfer',
	'/showcases/desk/*',
	'/showcases/external-service',
	'/showcases/forms/advanced/confirm',
	'/showcases/forms/advanced/draft',
	'/showcases/forms/advanced/edit',
	'/showcases/forms/advanced/reset',
	'/showcases/forms/basics/contact',
	'/showcases/forms/basics/settings',
	'/showcases/forms/patterns/dependent',
	'/showcases/forms/patterns/dynamic',
	'/showcases/forms/patterns/wizard',
	'/showcases/forms/validation/async',
	'/showcases/forms/validation/realtime',
	'/showcases/forms/validation/server',
	'/showcases/jobs',
	'/showcases/name-check',
	'/showcases/notifications/channels',
	'/showcases/notifications/pipeline',
	'/showcases/notifications/send',
	'/showcases/privacy/retention',
	'/showcases/toolkits/image-kit',
	'/showcases/toolkits/image-metadata',
	'/showcases/workers',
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

function addressPattern(address: string): RegExp {
	const source = address.replace(/\/(?:\[\[[^\]]+\]\]|\[\.{3}[^\]]+\]|\[[^\]]+\]|\*)/g, (segment) =>
		segment === '/*' || segment.startsWith('/[...') ? '(?:/.*)?' : segment.startsWith('/[[') ? '(?:/[^/]+)?' : '/[^/]+',
	);
	return new RegExp(`^${source}/?$`);
}

const renderedPatterns = RENDERED_ADDRESSES.map(addressPattern);
const requestStatePatterns = Object.entries(RENDERED_REQUEST_STATE).map(
	([address, state]) => [addressPattern(address), state] as const,
);

const localePrefix = new RegExp(`^/(?:${locales.filter((locale) => locale !== baseLocale).join('|')})(?=/|$)`);

function hasCookie(cookies: string, name: string): boolean {
	return cookies.split(';').some((pair) => pair.trim().startsWith(`${name}=`));
}

export function dataPreloadIsFile(url: URL, cookies = ''): boolean {
	const path = url.pathname.replace(localePrefix, '') || '/';
	if (renderedPatterns.some((pattern) => pattern.test(path))) return false;
	for (const [pattern, state] of requestStatePatterns) {
		if (!pattern.test(path)) continue;
		if (state.query.some((name) => url.searchParams.has(name))) return false;
		if (state.cookies.some((name) => hasCookie(cookies, name))) return false;
	}
	return true;
}

/** A guess here takes the bandwidth of the page the reader does ask for. Safari and Firefox report nothing. */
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

const INTENT_EVENTS = ['mouseover', 'mousedown', 'touchstart'] as const;

export function governPreloads(): () => void {
	for (const type of INTENT_EVENTS) document.addEventListener(type, narrowPreload, { capture: true, passive: true });
	return () => {
		for (const type of INTENT_EVENTS) document.removeEventListener(type, narrowPreload, { capture: true });
	};
}
