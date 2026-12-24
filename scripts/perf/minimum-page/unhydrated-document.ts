const HYDRATION_COMMENT = /<!--(?:\[[^>]*|\]|\$[\w-]*|)-->/g;
const MODULE_PRELOAD = /[ \t]*<link\b[^>]*\brel="modulepreload"[^>]*>\n?/g;
const SCRIPT = /[ \t]*<script\b[^>]*>([\s\S]*?)<\/script>\n?/g;
const START_CALL = /__sveltekit_\w+\s*=/;
const PAGE_DATA = /\bdata: \[[\s\S]*\],\s*form:/;

export interface DocumentParts {
	pageData: string;
	startScript: string;
	modulePreloads: string;
	hydrationComments: string;
}

/** What a prerendered SvelteKit document carries only so that the client can take it over. */
export function hydrationParts(html: string): DocumentParts {
	const start = [...html.matchAll(SCRIPT)].filter((match) => START_CALL.test(match[1])).map((match) => match[0]);
	const startScript = start.join('');
	return {
		pageData: startScript.match(PAGE_DATA)?.[0] ?? '',
		startScript,
		modulePreloads: (html.match(MODULE_PRELOAD) ?? []).join(''),
		hydrationComments: (html.match(HYDRATION_COMMENT) ?? []).join(''),
	};
}

/** The same page, hydrated as before, whose scripts are found only once its start script runs. */
export const withoutModulePreloads = (html: string): string => html.replace(MODULE_PRELOAD, '');

/** The same document without its client start: what `export const csr = false` would leave to read. */
export function withoutHydration(html: string): string {
	return html
		.replace(SCRIPT, (script, body: string) => (START_CALL.test(body) ? '' : script))
		.replace(MODULE_PRELOAD, '')
		.replace(HYDRATION_COMMENT, '');
}

/** Replaces every stylesheet link and style element with one inline sheet, at the first one's place. */
export function withInlineStyles(html: string, css: string): string {
	let placed = false;
	return html.replace(/[ \t]*(?:<link\b[^>]*\brel="stylesheet"[^>]*>|<style\b[^>]*>[\s\S]*?<\/style>)\n?/g, () => {
		if (placed) return '';
		placed = true;
		return `<style>${css}</style>\n`;
	});
}
