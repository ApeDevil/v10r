/**
 *   NODE_ENV=production bun run build
 *   node --experimental-strip-types scripts/cost/request-replay.ts [output directory]
 *
 * Routes every published address through the build's own table for each kind of visitor and counts
 * what answers. Then asks for each form page and sign-in-first page twice, once as the table
 * answers it and once from its function, and fails when a visitor would notice the difference.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { publishedAddresses } from './access-cost.ts';
import {
	type AnsweredBy,
	BROWSER_CLIENT,
	buildOutputSite,
	CRAWLER_CLIENT,
	type CrawlClient,
	placeholderEnvironment,
	SIGNED_IN_COOKIE,
} from './crawl-regression.ts';

const STATIC_DELIVERY = readFileSync('src/lib/server/http/static-delivery.ts', 'utf-8');

/** A list of page paths from `static-delivery.ts`, read as text: Node cannot load its imports. */
function declaredPages(name: string): string[] {
	const list = new RegExp(`export const ${name}[^=]*= \\[([\\s\\S]*?)\\n\\];`).exec(STATIC_DELIVERY)?.[1];
	if (!list) throw new Error(`request-replay: static-delivery.ts declares no ${name}`);
	return [...list.matchAll(/'([^']+)'/g)].map(([, path]) => path);
}

const FORM_PAGE_FILES = declaredPages('FORM_PAGE_FILES');
const SIGN_IN_FIRST_PAGES = declaredPages('SIGN_IN_FIRST_PAGES');
const LANGUAGES = ['', '/de', '/ru'];
const SIGN_IN = /^(?:\/(?:de|ru))?\/auth\//;
const withCookie = (name: string, cookie: string): CrawlClient => ({
	name,
	headers: { ...BROWSER_CLIENT.headers, cookie },
});
/** Its shell is personal, so the table sends every page view of it to the function. */
const RENDERED = withCookie('debug pairing', 'v10r_debug_owner=1');
const SIGNED_IN = withCookie('session-shaped cookie', SIGNED_IN_COOKIE);
const SHARED_SHELL = [
	BROWSER_CLIENT,
	CRAWLER_CLIENT,
	SIGNED_IN,
	withCookie('remembered German', 'PARAGLIDE_LOCALE=de'),
	withCookie('chosen style and consent', 'v10r_consent=analytics; v10r_style=%7B%22pid%22%3A%22P1%22%7D'),
];
const PERSONAL_SHELL = [RENDERED, withCookie('custom palette', 'v10r_style=%7B%22pid%22%3A%22CP_ab%22%7D')];

/** What a reader and a form post get from a page: its language, title, words and form fields. */
export function readable(html: string): string {
	const main = /<main\b[\s\S]*<\/main>/.exec(html)?.[0] ?? '';
	const fields = [...main.matchAll(/<(?:form|input|select|textarea|option|button)\b[^>]*>/g)].map(([tag]) =>
		[...tag.matchAll(/\s(action|method|name|type|value|required|checked|selected|href)(?:="([^"]*)")?/g)]
			.map(([, name, value]) => `${name}=${value ?? ''}`)
			.sort()
			.join(' '),
	);
	const words = main
		.replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	return JSON.stringify({
		lang: /<html[^>]*\blang="([^"]*)"/.exec(html)?.[1],
		title: /<title>([^<]*)/.exec(html)?.[1],
		canonical: /<link rel="canonical" href="https?:\/\/[^/]+([^"]*)"/.exec(html)?.[1],
		words,
		fields,
	});
}

if (import.meta.main) {
	placeholderEnvironment();
	const output = resolve(process.argv[2] ?? '.vercel/output');
	const site = buildOutputSite(output);
	const addresses = (
		await publishedAddresses(
			site,
			[readFileSync(join(output, 'static/sitemap-pages.xml'), 'utf-8')],
			LANGUAGES.map((prefix) => prefix || '/'),
		)
	).filter((address) => !SIGN_IN.test(address));
	console.log(`${addresses.length} published addresses`);
	for (const client of [...SHARED_SHELL, ...PERSONAL_SHELL]) {
		const tally: Record<AnsweredBy, number> = { file: 0, function: 0, route: 0 };
		for (const address of addresses) tally[(await site.answer(address, client, false)).answeredBy]++;
		console.log(
			`  ${client.name.padEnd(26)} files ${tally.file}, redirects ${tally.route}, functions ${tally.function}`,
		);
	}

	const differences: string[] = [];
	let compared = 0;
	for (const prefix of LANGUAGES) {
		for (const path of FORM_PAGE_FILES) {
			const address = `${prefix}${path}`;
			const rendered = await site.answer(address, RENDERED, true);
			for (const client of SHARED_SHELL) {
				const answer = await site.answer(address, client, true);
				compared++;
				if (answer.answeredBy !== 'file')
					differences.push(`${client.name} ${address}: answered by a ${answer.answeredBy}`);
				else if (readable(answer.body) !== readable(rendered.body))
					differences.push(`${client.name} ${address}: another page`);
			}
			const post = await site.answer(address, BROWSER_CLIENT, false, { method: 'POST', body: '' });
			const data = await site.answer(`${address}/__data.json`, BROWSER_CLIENT, false);
			for (const [what, answer] of Object.entries({ post, data }))
				if (answer.answeredBy !== 'function')
					differences.push(`${what} ${address}: answered by a ${answer.answeredBy}`);
		}
		for (const path of SIGN_IN_FIRST_PAGES) {
			const address = `${prefix}${path}`;
			for (const client of SHARED_SHELL) {
				const answer = await site.answer(address, client, true);
				const own = await site.answer(
					address,
					{
						name: client.name,
						headers: { ...client.headers, cookie: `${client.headers.cookie ?? ''}; ${SIGNED_IN_COOKIE}` },
					},
					true,
				);
				compared++;
				if (answer.answeredBy !== (client === SIGNED_IN ? 'function' : 'route'))
					differences.push(`${client.name} ${address}: answered by a ${answer.answeredBy}`);
				if (answer.status !== own.status || answer.location !== own.location)
					differences.push(
						`${client.name} ${address}: ${answer.status} ${answer.location}, the page says ${own.status} ${own.location}`,
					);
			}
		}
	}
	console.log(`${compared} answers compared with the page's function: ${differences.length} difference(s)`);
	for (const difference of differences) console.log(`  - ${difference}`);
	process.exit(differences.length > 0 ? 1 : 0);
}
