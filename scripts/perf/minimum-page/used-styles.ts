export interface ElementState {
	selector: string;
	html: string;
}

type Rule =
	| { kind: 'style'; selectors: string[]; declarations: string[] }
	| { kind: 'nested'; selectors: string[]; body: string }
	| { kind: 'group'; prelude: string; rules: Rule[] }
	| { kind: 'face'; body: string }
	| { kind: 'named'; name: string; text: string }
	| { kind: 'statement'; text: string };

/** Splits at a separator outside quotes, brackets and escapes. */
export function splitOutside(text: string, separator: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let quote = '';
	let from = 0;
	for (let at = 0; at < text.length; at++) {
		const char = text[at];
		if (char === '\\') at++;
		else if (quote) quote = char === quote ? '' : quote;
		else if (char === '"' || char === "'") quote = char;
		else if (char === '(' || char === '[' || char === '{') depth++;
		else if (char === ')' || char === ']' || char === '}') depth--;
		else if (char === separator && depth === 0) {
			parts.push(text.slice(from, at).trim());
			from = at + 1;
		}
	}
	parts.push(text.slice(from).trim());
	return parts.filter(Boolean);
}

function* topLevelBlocks(css: string): Generator<{ prelude: string; body: string | null }> {
	let depth = 0;
	let quote = '';
	let from = 0;
	let open = 0;
	for (let at = 0; at < css.length; at++) {
		const char = css[at];
		if (char === '\\') at++;
		else if (quote) quote = char === quote ? '' : quote;
		else if (char === '"' || char === "'") quote = char;
		else if (char === '(' && css.startsWith('url(', at - 3) && !/["']/.test(css[at + 1])) at = css.indexOf(')', at);
		else if (char === '{' && depth++ === 0) open = at;
		else if (char === '}' && --depth === 0) {
			yield { prelude: css.slice(from, open).trim(), body: css.slice(open + 1, at) };
			from = at + 1;
		} else if (char === ';' && depth === 0) {
			yield { prelude: css.slice(from, at).trim(), body: null };
			from = at + 1;
		}
	}
}

/** Reads a built (minified) stylesheet as written, so that prefixes and fallbacks survive. */
export function parseStyles(css: string): Rule[] {
	const rules: Rule[] = [];
	for (const { prelude, body } of topLevelBlocks(css.replace(/\/\*[\s\S]*?\*\//g, ''))) {
		if (body === null) rules.push({ kind: 'statement', text: `${prelude};` });
		else if (prelude.startsWith('@font-face')) rules.push({ kind: 'face', body });
		else if (/^@(-webkit-)?keyframes|^@property/.test(prelude))
			rules.push({ kind: 'named', name: prelude.split(/\s+/)[1], text: `${prelude}{${body}}` });
		else if (prelude.startsWith('@')) rules.push({ kind: 'group', prelude, rules: parseStyles(body) });
		else if (/(?<!\\)\{/.test(body.replace(/"[^"]*"/g, '')))
			rules.push({ kind: 'nested', selectors: splitOutside(prelude, ','), body });
		else rules.push({ kind: 'style', selectors: splitOutside(prelude, ','), declarations: splitOutside(body, ';') });
	}
	return rules;
}

export function selectorsOf(rules: readonly Rule[]): string[] {
	const found = new Set<string>();
	const gather = (list: readonly Rule[]) => {
		for (const rule of list) {
			if (rule.kind === 'group') gather(rule.rules);
			else if (rule.kind === 'style' || rule.kind === 'nested') for (const one of rule.selectors) found.add(one);
		}
	};
	gather(rules);
	return [...found];
}

const DYNAMIC =
	/(?<!\\)::?(?:before|after|placeholder|selection|marker|backdrop|file-selector-button|first-letter|first-line|-webkit-[\w-]+|-moz-[\w-]+|hover|focus-visible|focus-within|focus|active|visited|link|target|disabled|enabled|checked|indeterminate|placeholder-shown|autofill|open|popover-open|modal|fullscreen)(?![\w-])(?:\([^()]*\))?/g;
const EMPTY_FUNCTION = /(?<!\\):(?:not|is|where|has)\(\s*(?:,\s*)*\)/g;

/** The element a selector would style, whatever its interaction state; pseudo-elements stand for their host. */
export function restingSelector(selector: string): string {
	const still = selector.replace(DYNAMIC, '').replace(EMPTY_FUNCTION, '').replace(EMPTY_FUNCTION, '');
	const filled = still
		.replace(/^\s*(?=[>+~])/, '*')
		.replace(/([>+~]\s*)(?=[>+~]|$)/g, '$1*')
		.trim();
	return filled || '*';
}

/**
 * Runs in the page: which selectors match an element it holds now, in either theme, or once
 * `states` replace the named elements. A selector the browser refuses counts as matching.
 */
export function matchingSelectors({ probes, states }: { probes: string[]; states: ElementState[] }): number[] {
	const root = document.documentElement;
	const matched = new Set<number>();
	const observe = () => {
		for (const dark of [false, true]) {
			root.classList.toggle('dark', dark);
			for (const [at, probe] of probes.entries()) {
				if (matched.has(at)) continue;
				try {
					if (document.querySelector(probe)) matched.add(at);
				} catch {
					matched.add(at);
				}
			}
		}
	};
	observe();
	for (const state of states) {
		const element = document.querySelector(state.selector);
		if (!element) throw new Error(`No element for the page state ${state.selector}`);
		element.outerHTML = state.html;
	}
	observe();
	return [...matched];
}

/**
 * The rules with a matched selector, every viewport's included, without the custom properties,
 * keyframes and typed properties nothing kept refers to, and with only the font files `fonts` names.
 */
export function usedStyles(
	rules: readonly Rule[],
	{ matched, fonts, markup }: { matched: ReadonlySet<string>; fonts: readonly string[]; markup: string },
): string {
	const print = (list: readonly Rule[], properties: ReadonlySet<string> | null, context: string): string =>
		list
			.map((rule) => {
				if (rule.kind === 'statement') return rule.text;
				if (rule.kind === 'face')
					return fonts.some((file) => rule.body.includes(file)) ? `@font-face{${rule.body}}` : '';
				if (rule.kind === 'named') return properties === null || context.includes(rule.name) ? rule.text : '';
				if (rule.kind === 'group') {
					const inner = print(rule.rules, properties, context);
					return inner && `${rule.prelude}{${inner}}`;
				}
				const selectors = rule.selectors.filter((selector) => matched.has(selector));
				if (selectors.length === 0) return '';
				if (rule.kind === 'nested') return `${selectors.join(',')}{${rule.body}}`;
				const declarations = rule.declarations.filter((declaration) => {
					const property = declaration.match(/^(--[\w-]+)\s*:/)?.[1];
					return !property || properties === null || properties.has(property);
				});
				return declarations.length > 0 ? `${selectors.join(',')}{${declarations.join(';')}}` : '';
			})
			.join('');
	let css = print(rules, null, '');
	for (let before = Number.POSITIVE_INFINITY; css.length < before; ) {
		before = css.length;
		const properties = new Set([...(css + markup).matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1]));
		const context = css.replace(/@(?:-webkit-)?(?:keyframes|property)\s+[\w-]+/g, '');
		css = print(rules, properties, context);
	}
	return css;
}
