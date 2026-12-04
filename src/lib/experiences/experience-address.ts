/**
 * State ↔ address: the handoff format of a portable experience. A state travels as the
 * website URL that shows it, because a URL is the one representation every party already
 * handles — a browser opens it, a person shares it, a chat model reads it, an MCP tool accepts
 * it, and the receiving side reconstructs the state from it deterministically. No token, no
 * server-side session, nothing to expire: a handoff is stateless.
 *
 * Accepted on the way in: a full URL on any origin (only the path counts, so a preview and the
 * production domain hand off alike), a site path with or without a locale prefix, or a bare
 * class id.
 */
import {
	PRODUCT_BROWSER_EXPERIENCE,
	PRODUCT_BROWSER_PATH,
	type ProductBrowserState,
	productBrowserPath,
} from './product-browser-experience.ts';

/** Locale prefixes the site serves besides the default (`project.inlang/settings.json`). */
const LOCALE_PREFIXES = ['de', 'ru'] as const;

/** The production origin, for addresses written where no request names one. */
export const SITE_ORIGIN = 'https://www.v10r.dev';

export function addressOf(state: ProductBrowserState, origin: string = SITE_ORIGIN): string {
	return `${origin.replace(/\/$/, '')}${productBrowserPath(state.classId)}`;
}

/** The state an address names, or undefined when it names no state of this experience. */
export function stateFromAddress(address: string): ProductBrowserState | undefined {
	const text = address.trim();
	if (text === '' || text.length > 2048) return undefined;
	let path = text;
	if (/^https?:\/\//i.test(text)) {
		try {
			path = new URL(text).pathname;
		} catch {
			return undefined;
		}
	} else if (!text.startsWith('/')) {
		// A bare class id.
		return PRODUCT_BROWSER_EXPERIENCE.parseState({ classId: text.replace(/\/+$/, '') });
	}
	path = decodeURIComponent(path).replace(/\/+$/, '');
	const locale = LOCALE_PREFIXES.find((prefix) => path === `/${prefix}` || path.startsWith(`/${prefix}/`));
	if (locale) path = path.slice(locale.length + 1);
	if (path === PRODUCT_BROWSER_PATH) return { classId: '' };
	if (!path.startsWith(`${PRODUCT_BROWSER_PATH}/`)) return undefined;
	return PRODUCT_BROWSER_EXPERIENCE.parseState({ classId: path.slice(PRODUCT_BROWSER_PATH.length + 1) });
}

/** What to say to an AI assistant so it continues from this state. Plain language, the URL inside. */
export function handoffPrompt(address: string): string {
	return `Open the v10r 3D Product Browser at ${address} and walk me through what is shown there: the selected heat-pump class, what it unfolds into, and what each kind means.`;
}

/**
 * Prefilled-prompt links into AI assistants. Neither is a documented API: both are URL
 * conventions the assistants' own web apps honour at the time of writing (2026-12), so they are
 * offered as a convenience, tested by hand, and may stop working without notice. What arrives
 * is a prompt with the URL; the assistant then reads the page (and its structured data) or,
 * where the person has connected the experiences MCP server, calls it. It never embeds the page.
 */
export function assistantHandoffLinks(address: string): { chatgpt: string; claude: string } {
	const prompt = encodeURIComponent(handoffPrompt(address));
	return { chatgpt: `https://chatgpt.com/?q=${prompt}`, claude: `https://claude.ai/new?q=${prompt}` };
}
