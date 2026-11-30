/**
 * Hardcoded colours in source, found where they can mean a colour: CSS (a `<style>` block or a
 * `.css` file, comments removed), markup attribute values, and string/template literals of
 * TypeScript (scanned with the TypeScript scanner, so comments never count). A GitHub issue
 * number in a comment or "Invoice #1042" in prose is never a colour.
 *
 * Forms detected:
 * - hex (`#fff`, `#ffffff80`) in CSS and in literals that are only a colour or CSS-like text;
 * - colour functions with literal channels (`rgb(0 0 0 / .5)`, `oklch(0.7 0.1 30)`);
 * - named colours in a colour-bearing CSS declaration (`fill: white`, `var(--x, green)`);
 * - UnoCSS default-palette utilities (`bg-black/50`, `text-white`, `border-red-500`) in markup
 *   classes and literals.
 *
 * Read by `color-token.gate.test.ts` and the inventory script. Test and tooling code only.
 */
import { createHash } from 'node:crypto';
import { parse } from 'svelte/compiler';
import ts from 'typescript';

export interface ColorLiteral {
	file: string;
	line: number;
	/** The colour text as written. */
	literal: string;
	/** Where it was found. */
	context: 'css' | 'markup' | 'script';
	/** Stable identity: file, literal, digest of its surrounding text, ordinal among equals. */
	id: string;
}

const NAMED = [
	'black',
	'white',
	'red',
	'green',
	'blue',
	'yellow',
	'orange',
	'purple',
	'gray',
	'grey',
	'pink',
	'brown',
	'cyan',
	'magenta',
	'navy',
	'teal',
	'olive',
	'maroon',
	'lime',
	'aqua',
	'fuchsia',
	'silver',
	'gold',
	'indigo',
	'violet',
	'crimson',
	'coral',
	'salmon',
	'tomato',
	'khaki',
	'beige',
	'ivory',
	'lavender',
	'turquoise',
	'tan',
	'wheat',
	'snow',
	'linen',
	'chocolate',
	'firebrick',
	'darkgray',
	'lightgray',
	'darkgrey',
	'lightgrey',
	'whitesmoke',
	'gainsboro',
];
const UNO_HUES =
	'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const UNO_PALETTE = new RegExp(
	`(?<![\\w-])(?:bg|text|border(?:-[trblxy])?|fill|stroke|ring|outline|from|via|to|divide|shadow|decoration|accent|caret|placeholder)-(?:black|white|(?:${UNO_HUES})-\\d{2,3})(?:\\/\\d{1,3})?(?![\\w-])`,
	'g',
);
const HEX = /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const COLOR_FN = /(?<![\w-])(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*[-+]?[\d.]/g;
const COLOR_PROPERTY =
	/(?:^|[;{\s])((?:background(?:-color)?|color|border(?:-(?:top|right|bottom|left|block|inline))?(?:-color)?|outline(?:-color)?|fill|stroke|stop-color|flood-color|lighting-color|caret-color|accent-color|text-decoration(?:-color)?|box-shadow|text-shadow|column-rule(?:-color)?|--[\w-]+))\s*:\s*([^;}]+)/g;
const NAMED_WORD = new RegExp(`(?<![\\w-])(?:${NAMED.join('|')})(?![\\w-])`, 'gi');

function lineAt(text: string, offset: number): number {
	let line = 1;
	for (let i = 0; i < offset && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
	return line;
}

/** Colours inside CSS text (comments must already be blanked, offsets preserved). */
function cssColors(css: string): Array<{ index: number; literal: string }> {
	const found: Array<{ index: number; literal: string }> = [];
	for (const m of css.matchAll(HEX)) found.push({ index: m.index, literal: m[0] });
	for (const m of css.matchAll(COLOR_FN)) found.push({ index: m.index, literal: m[0] });
	for (const decl of css.matchAll(COLOR_PROPERTY)) {
		const valueStart = (decl.index ?? 0) + decl[0].length - decl[2].length;
		// Named colours count only in a colour-bearing value, and never inside an identifier
		// (`--color-white-ish`) or a url().
		const value = decl[2].replace(/url\([^)]*\)/g, (u) => ' '.repeat(u.length));
		for (const m of value.matchAll(NAMED_WORD)) {
			const before = value.slice(0, m.index);
			if (/--[\w-]*$/.test(before)) continue;
			found.push({ index: valueStart + m.index, literal: m[0] });
		}
	}
	return found;
}

/** Blank `/* … *\/` comments, keeping offsets. */
function blankCssComments(css: string): string {
	return css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
}

/** Colours inside one string literal's text. */
function literalColors(text: string): Array<{ index: number; literal: string }> {
	const found: Array<{ index: number; literal: string }> = [];
	for (const m of text.matchAll(UNO_PALETTE)) found.push({ index: m.index, literal: m[0] });
	for (const m of text.matchAll(COLOR_FN)) found.push({ index: m.index, literal: m[0] });
	// A hex counts in a literal that is a colour or CSS-like text, not in prose ("Invoice #1042").
	const cssLike = /^\s*#[0-9a-fA-F]{3,8}\s*$/.test(text) || /[:;{]/.test(text) || /^\s*(?:\d|var\()/.test(text);
	if (cssLike) for (const m of text.matchAll(HEX)) found.push({ index: m.index, literal: m[0] });
	if (/[:;]/.test(text)) for (const c of cssColors(text)) if (!/^#|\(/.test(c.literal)) found.push(c);
	return found;
}

/** String and template literal texts of TypeScript source, with their offsets (parsed, so comments and regexes never count). */
function scriptLiterals(code: string): Array<{ start: number; text: string }> {
	const sourceFile = ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
	const out: Array<{ start: number; text: string }> = [];
	const visit = (node: ts.Node): void => {
		if (
			ts.isStringLiteral(node) ||
			ts.isNoSubstitutionTemplateLiteral(node) ||
			ts.isTemplateHead(node) ||
			ts.isTemplateMiddle(node) ||
			ts.isTemplateTail(node)
		) {
			out.push({ start: node.getStart(sourceFile) + 1, text: node.text });
		}
		ts.forEachChild(node, visit);
	};
	visit(sourceFile);
	return out;
}

interface AstNode {
	type: string;
	start: number;
	end: number;
	[key: string]: unknown;
}

function walkMarkup(node: unknown, visit: (n: AstNode) => void): void {
	if (!node || typeof node !== 'object') return;
	if (Array.isArray(node)) {
		for (const child of node) walkMarkup(child, visit);
		return;
	}
	const n = node as AstNode;
	if (typeof n.type === 'string') visit(n);
	for (const [key, value] of Object.entries(n)) {
		if (key === 'instance' || key === 'module' || key === 'css' || key === 'metadata' || key === 'expression') continue;
		if (value && typeof value === 'object') walkMarkup(value, visit);
	}
}

function withIdentity(
	file: string,
	source: string,
	raw: Array<Omit<ColorLiteral, 'id' | 'file' | 'line'> & { index: number }>,
): ColorLiteral[] {
	const seen = new Map<string, number>();
	return raw
		.sort((a, b) => a.index - b.index)
		.filter((c, i, all) => i === 0 || !(all[i - 1].index === c.index && all[i - 1].literal === c.literal))
		.map((c) => {
			const lineStart = source.lastIndexOf('\n', c.index) + 1;
			const lineEnd = source.indexOf('\n', c.index);
			const around = source
				.slice(lineStart, lineEnd === -1 ? undefined : lineEnd)
				.replace(/\s+/g, ' ')
				.trim();
			const digest = createHash('sha1').update(around).digest('hex').slice(0, 8);
			const base = `${file}::${c.literal}::${digest}`;
			const ordinal = (seen.get(base) ?? 0) + 1;
			seen.set(base, ordinal);
			return {
				file,
				line: lineAt(source, c.index),
				literal: c.literal,
				context: c.context,
				id: ordinal === 1 ? base : `${base}#${ordinal}`,
			};
		});
}

/** Every hardcoded colour in one source file (`.svelte`, `.ts`, `.js` or `.css`). */
export function colorLiterals(source: string, file: string): ColorLiteral[] {
	type Raw = Omit<ColorLiteral, 'id' | 'file' | 'line'> & { index: number };
	const raw: Raw[] = [];
	const fromScript = (code: string, offset: number) => {
		for (const lit of scriptLiterals(code))
			for (const c of literalColors(lit.text))
				raw.push({ index: offset + lit.start + c.index, literal: c.literal, context: 'script' });
	};
	if (file.endsWith('.css')) {
		for (const c of cssColors(blankCssComments(source))) raw.push({ ...c, context: 'css' });
	} else if (file.endsWith('.svelte')) {
		const ast = parse(source, { modern: true }) as unknown as {
			css: { content: { start: number; styles: string } } | null;
			instance: { content: AstNode } | null;
			module: { content: AstNode } | null;
			fragment: unknown;
		};
		if (ast.css) {
			const base = ast.css.content.start;
			for (const c of cssColors(blankCssComments(ast.css.content.styles)))
				raw.push({ index: base + c.index, literal: c.literal, context: 'css' });
		}
		for (const script of [ast.instance, ast.module]) {
			if (!script) continue;
			const { start, end } = script.content;
			fromScript(source.slice(start, end), start);
		}
		walkMarkup(ast.fragment, (node) => {
			if (node.type === 'Attribute' && Array.isArray(node.value)) {
				for (const part of node.value as AstNode[]) {
					if (part.type !== 'Text') continue;
					const text = String(part.data ?? '');
					const name = String(node.name ?? '');
					const colors = name === 'style' ? cssColors(`${text};`) : literalColors(text);
					for (const c of colors) raw.push({ index: part.start + c.index, literal: c.literal, context: 'markup' });
				}
			}
			if (node.type === 'ExpressionTag' || (node.type === 'Attribute' && !Array.isArray(node.value))) {
				// Expressions in markup (`class={cn('bg-black/50')}`): scan their literal source.
				const expr = (node.type === 'ExpressionTag' ? node : (node.value as AstNode | undefined)) as
					| AstNode
					| undefined;
				if (expr && typeof expr.start === 'number' && typeof expr.end === 'number') {
					fromScript(source.slice(expr.start, expr.end), expr.start);
				}
			}
		});
	} else {
		fromScript(source, 0);
	}
	return withIdentity(file, source, raw);
}
