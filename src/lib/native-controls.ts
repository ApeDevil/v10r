/**
 * Native interactive controls in Svelte source, found by the Svelte compiler's parser rather than
 * by text matching: comments, strings and code samples are never counted, a multi-line tag is
 * read whole, and a headless trigger child (`{...props}`) is recognised.
 *
 * Read by the component-first gate (`component-first.gate.test.ts`) and the inventory script
 * (`scripts/frontend/control-inventory.ts`). Test and tooling code only: never imported by the
 * application.
 */
import { createHash } from 'node:crypto';
import { parse } from 'svelte/compiler';

/** One native control as the gate sees it. */
export interface NativeControl {
	/** Repo-relative path. */
	file: string;
	/** 1-based line of the opening tag (for messages only; never part of the identity). */
	line: number;
	/** `button`, `input[type=file]`, `span[role=button]`, … */
	signature: string;
	/**
	 * Stable identity: file, signature and a digest of the tag's behaviour-bearing attributes
	 * (everything but `class` and `style`), plus an ordinal among identical tags in the file.
	 * Moving code does not change it; adding a control always yields a new one, even when another
	 * control of the same file was removed in the same change.
	 */
	id: string;
	/** Why the control needs no listing, when it needs none. */
	allowed?: 'hidden-input' | 'headless-trigger-child' | 'primitive';
}

const CONTROL_ELEMENTS = new Set(['button', 'input', 'select', 'textarea']);
const WIDGET_ROLES = new Set([
	'button',
	'checkbox',
	'combobox',
	'link',
	'menuitem',
	'menuitemcheckbox',
	'menuitemradio',
	'option',
	'radio',
	'slider',
	'spinbutton',
	'switch',
	'tab',
	'textbox',
]);

/** The directory whose components own native controls by definition (the primitive layer). */
const PRIMITIVES = 'src/lib/components/primitives/';

interface AstAttribute {
	type: string;
	name?: string;
	start: number;
	end: number;
	value?: unknown;
	expression?: { type: string; name?: string };
}

interface AstElement {
	type: string;
	name: string;
	start: number;
	end: number;
	attributes: AstAttribute[];
}

/** A static attribute value (`type="file"`), or undefined when absent or dynamic. */
function staticValue(el: AstElement, name: string): string | undefined {
	const attr = el.attributes.find((a) => a.type === 'Attribute' && a.name === name);
	if (!attr) return undefined;
	if (attr.value === true) return '';
	const parts = Array.isArray(attr.value) ? attr.value : [attr.value];
	if (parts.length !== 1) return undefined;
	const part = parts[0] as { type?: string; data?: string };
	return part?.type === 'Text' ? part.data : undefined;
}

function hasAttribute(el: AstElement, name: string): boolean {
	return el.attributes.some((a) => a.type === 'Attribute' && a.name === name);
}

/** `button`, `input[type=file]`, `div[role=slider]`, or null when not a control. */
function controlSignature(el: AstElement): string | null {
	const role = staticValue(el, 'role');
	const type = staticValue(el, 'type');
	const isControl =
		CONTROL_ELEMENTS.has(el.name) ||
		(role !== undefined && WIDGET_ROLES.has(role)) ||
		hasAttribute(el, 'contenteditable');
	if (!isControl) return null;
	let sig = el.name;
	if (type !== undefined && el.name === 'input') sig += `[type=${type}]`;
	else if (el.name === 'input') sig += hasAttribute(el, 'type') ? '[type=?]' : '';
	if (role !== undefined) sig += `[role=${role}]`;
	if (hasAttribute(el, 'contenteditable')) sig += '[contenteditable]';
	return sig;
}

/** The tag's behaviour-bearing attribute text, whitespace-normalised, class and style left out. */
function behaviourText(source: string, el: AstElement): string {
	return el.attributes
		.filter((a) => !(a.type === 'Attribute' && (a.name === 'class' || a.name === 'style')))
		.filter((a) => a.type !== 'ClassDirective' && a.type !== 'StyleDirective')
		.map((a) => source.slice(a.start, a.end).replace(/\s+/g, ' ').trim())
		.join(' ');
}

function lineOf(source: string, offset: number): number {
	let line = 1;
	for (let i = 0; i < offset; i++) if (source.charCodeAt(i) === 10) line++;
	return line;
}

/** Depth-first walk over every template node (blocks, snippets, component children). */
function walk(node: unknown, visit: (el: AstElement) => void): void {
	if (!node || typeof node !== 'object') return;
	if (Array.isArray(node)) {
		for (const child of node) walk(child, visit);
		return;
	}
	const n = node as Record<string, unknown>;
	if (n.type === 'RegularElement' || n.type === 'SvelteElement') visit(n as unknown as AstElement);
	for (const [key, value] of Object.entries(n)) {
		// Scripts and expressions hold no markup; attributes are read through their element.
		if (key === 'instance' || key === 'module' || key === 'expression' || key === 'attributes' || key === 'metadata')
			continue;
		if (value && typeof value === 'object') walk(value, visit);
	}
}

/** Every native control in one Svelte file's source. Throws on a parse error (never "none found"). */
export function nativeControls(source: string, file: string): NativeControl[] {
	const ast = parse(source, { modern: true }) as unknown as { fragment: unknown };
	const found: NativeControl[] = [];
	const seen = new Map<string, number>();
	walk(ast.fragment, (el) => {
		const signature = controlSignature(el);
		if (!signature) return;
		const digest = createHash('sha1').update(behaviourText(source, el)).digest('hex').slice(0, 8);
		const base = `${file}::${signature}::${digest}`;
		const ordinal = (seen.get(base) ?? 0) + 1;
		seen.set(base, ordinal);
		const control: NativeControl = {
			file,
			line: lineOf(source, el.start),
			signature,
			id: ordinal === 1 ? base : `${base}#${ordinal}`,
		};
		if (signature === 'input[type=hidden]') control.allowed = 'hidden-input';
		else if (el.attributes.some((a) => a.type === 'SpreadAttribute' && a.expression?.name === 'props'))
			control.allowed = 'headless-trigger-child';
		else if (file.startsWith(PRIMITIVES)) control.allowed = 'primitive';
		found.push(control);
	});
	return found;
}
