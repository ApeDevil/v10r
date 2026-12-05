/**
 * State ↔ address: the handoff format of every portable experience. A state travels as the
 * website URL that shows it, because a URL is the one representation every party already handles
 * — a browser opens it, a person shares it, a chat model reads it, an MCP tool accepts it — and
 * the receiving side reconstructs the state from it deterministically. No token, no server-side
 * session, nothing to expire: a handoff is stateless.
 *
 * How a state is written is the experience's own (`ExperienceContract.addressing`); this module
 * adds what is common to all of them: the origin, locale prefixes, and reading an address that
 * came from anywhere without trusting it.
 *
 * Accepted on the way in: a full `http(s)` URL on any origin (only path and query count, so a
 * preview and the production domain hand off alike), or a site path, with or without a locale
 * prefix. Refused with a reason: anything longer than 2,048 characters, another scheme, broken
 * percent-encoding, a path no experience lives at.
 */
import type { ExperienceContract, ExperienceIssue } from './experience-contract.ts';

/** Locale prefixes the site serves besides the default (`project.inlang/settings.json`). */
const LOCALE_PREFIXES = ['de', 'ru'] as const;

/** The production origin, for addresses written where no request names one. */
export const SITE_ORIGIN = 'https://www.v10r.dev';

/** Longest address read at all. */
export const MAX_ADDRESS_LENGTH = 2048;

// biome-ignore lint/suspicious/noExplicitAny: a list of contracts over different states is read by id and path only
export type AnyExperienceContract = ExperienceContract<any, any>;

/** The website address of a state: the page that shows it. */
export function addressOf<S>(contract: ExperienceContract<S, unknown>, state: S, origin: string = SITE_ORIGIN): string {
	const base = origin.replace(/\/$/, '');
	const { addressing } = contract;
	if (addressing.toSuffix) return `${base}${addressing.path}${addressing.toSuffix(state)}`;
	return `${base}${addressing.path}${stateQuery(contract, state)}`;
}

/** The state as a query string (`?a=1&b=2`, or `''` for the initial state): what the API routes take. */
export function stateQuery<S>(contract: ExperienceContract<S, unknown>, state: S): string {
	const query = new URLSearchParams(contract.addressing.toParams(state)).toString();
	return query === '' ? '' : `?${query}`;
}

export interface AddressReading {
	/** The experience the address belongs to, when it belongs to one. */
	contract?: AnyExperienceContract;
	/** The state it names; undefined when nothing usable was found. */
	state?: unknown;
	issues: ExperienceIssue[];
}

const refused = (message: string, contract?: AnyExperienceContract): AddressReading => ({
	...(contract ? { contract } : {}),
	issues: [{ field: 'address', message }],
});

/** Which experience an address belongs to, and the state it names — never throws. */
export function readAddress(contracts: readonly AnyExperienceContract[], address: string): AddressReading {
	const text = address.trim();
	if (text === '') return refused('The address is empty.');
	if (text.length > MAX_ADDRESS_LENGTH) return refused(`The address is longer than ${MAX_ADDRESS_LENGTH} characters.`);
	if (!/^https?:\/\//i.test(text) && !text.startsWith('/')) {
		return refused('An address is a v10r URL (https://…) or a site path starting with "/".');
	}
	let url: URL;
	try {
		url = new URL(text, SITE_ORIGIN);
	} catch {
		return refused('That is not a readable URL.');
	}
	let path: string;
	try {
		path = decodeURIComponent(url.pathname);
	} catch {
		return refused('The address has broken percent-encoding.');
	}
	path = path.replace(/\/+$/, '') || '/';
	const locale = LOCALE_PREFIXES.find((prefix) => path === `/${prefix}` || path.startsWith(`/${prefix}/`));
	if (locale) path = path.slice(locale.length + 1) || '/';

	const contract = [...contracts]
		.sort((a, b) => b.addressing.path.length - a.addressing.path.length)
		.find(
			(candidate) =>
				path === candidate.addressing.path ||
				(candidate.addressing.fromSuffix !== undefined && path.startsWith(`${candidate.addressing.path}/`)),
		);
	if (!contract) return refused('No v10r portable experience lives at that address.');

	const suffix = path.slice(contract.addressing.path.length);
	if (suffix !== '' && contract.addressing.fromSuffix) {
		const state = contract.addressing.fromSuffix(suffix);
		return state === undefined
			? refused('The address names no state of this experience.', contract)
			: { contract, state, issues: [] };
	}
	const reading = contract.addressing.fromParams(url.searchParams);
	return { contract, ...(reading.state !== undefined ? { state: reading.state } : {}), issues: [...reading.issues] };
}

/** What to say to an AI assistant so it continues from a state. Plain language, the URL inside. */
export function handoffPrompt(contract: { title: string }, address: string): string {
	return `Open the v10r portable experience "${contract.title}" at ${address} and walk me through what it shows there, then help me continue from that exact state.`;
}

/**
 * Prefilled-prompt links into AI assistants. Neither is a documented API: both are URL
 * conventions the assistants' own web apps honour at the time of writing (2026-12), so they are
 * offered as a convenience, tested by hand, and may stop working without notice. What arrives
 * is a prompt with the URL; the assistant then reads the page (and its structured data) or,
 * where the person has connected the experiences MCP server, calls it. It never embeds the page.
 */
export function assistantHandoffLinks(prompt: string): { chatgpt: string; claude: string } {
	const encoded = encodeURIComponent(prompt);
	return { chatgpt: `https://chatgpt.com/?q=${encoded}`, claude: `https://claude.ai/new?q=${encoded}` };
}
