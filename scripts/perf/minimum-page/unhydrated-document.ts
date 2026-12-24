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

export const withoutModulePreloads = (html: string): string => html.replace(MODULE_PRELOAD, '');

export function withoutHydration(html: string): string {
	return html
		.replace(SCRIPT, (script, body: string) => (START_CALL.test(body) ? '' : script))
		.replace(MODULE_PRELOAD, '')
		.replace(HYDRATION_COMMENT, '');
}

export function withInlineStyles(html: string, css: string): string {
	let placed = false;
	return html.replace(/[ \t]*(?:<link\b[^>]*\brel="stylesheet"[^>]*>|<style\b[^>]*>[\s\S]*?<\/style>)\n?/g, () => {
		if (placed) return '';
		placed = true;
		return `<style>${css}</style>\n`;
	});
}
