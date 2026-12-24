import type { Plugin } from 'vite';

const MESSAGE_MODULE = /\/src\/lib\/paraglide\/messages\/(?!_index)[^/?]+\.js$/;
const EXPORTED = /export const (\w+) = [\s\S]*?\{\n\tconst locale = experimentalStaticLocale[^\n]*\n([\s\S]*?)\n\}\);?\s*$/;
const CHOICE = /^\t(?:if \(locale === "([\w-]+)"\) )?return (\w+)\(inputs\)$/;

/**
 * Paraglide writes into every message its own function per language and its own choice between them.
 * In the browser that choice weighs more than many of the words. This rewrites a message to one call
 * of `messageInLocale` with its texts; a module of any other shape stays as Paraglide wrote it.
 */
export function compactMessage(code: string, locales: readonly string[]): string | undefined {
	const exported = code.match(EXPORTED);
	if (!exported) return undefined;
	const [, name, body] = exported;
	const choices = body.split('\n').map((line) => line.match(CHOICE));
	if (choices.length !== locales.length) return undefined;
	const texts: string[] = [];
	for (const [at, choice] of choices.entries()) {
		const isLast = at === locales.length - 1;
		if (!choice || choice[1] !== (isLast ? undefined : locales[at])) return undefined;
		const text = code.match(
			new RegExp(`^const ${choice[2]} = .*? \\*/ \\((i?)\\) => \\{\\n\\treturn .*? \\*/ \\((\`.*\`)\\)\\n\\};$`, 'm'),
		);
		if (!text) return undefined;
		texts.push(text[1] ? `(i) => ${text[2]}` : text[2]);
	}
	return `import { messageInLocale } from '#lib/i18n/message-in-locale.ts';
export const ${name} = /* @__PURE__ */ messageInLocale(${texts.join(', ')});
`;
}

export function compactMessages(locales: readonly string[]): Plugin {
	return {
		name: 'v10r:compact-messages',
		apply: 'build',
		transform: {
			filter: { id: MESSAGE_MODULE },
			handler(code) {
				const compact = compactMessage(code, locales);
				return compact === undefined ? null : { code: compact, map: { mappings: '' } };
			},
		},
	};
}
