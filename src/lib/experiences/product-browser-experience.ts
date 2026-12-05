/**
 * The 3D Product Browser as a portable experience: the heat-pump class hierarchy, one selected
 * class as the whole state, and the same moves a person makes with the glyphs (open a class, step
 * up, look one up by name). The website, its WebMCP site tools, the experiences MCP server and
 * its MCP Apps View all run these functions; none of them restates the hierarchy or the moves.
 *
 * The state is exactly what the website's address already carries (`class-view.ts`: "the
 * address is the only navigation state"), so a state and a URL are interchangeable.
 */
import { type ClassView, classView, upFrom } from '#lib/showcases/3d/product-browser/class-view.ts';
import {
	childClasses,
	type DepictionStatus,
	HEAT_PUMP_CLASSES,
	type ProductClass,
	parentClassId,
} from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import type { ExperienceAction, ExperienceContract } from './experience-contract.ts';

export const PRODUCT_BROWSER_EXPERIENCE_ID = 'product-browser';

/** The website path the browser lives at. A class id follows it, `/`-separated. */
export const PRODUCT_BROWSER_PATH = '/showcases/3d/product-browser';

export interface ProductBrowserState {
	/** A class id from the hierarchy, or `''` for the browser's entry. */
	classId: string;
}

export interface ProductClassSummary {
	id: string;
	label: string;
	/** The glyph that depicts it: the renderer's input, not the class's identity. */
	glyph: string;
	depiction: DepictionStatus;
	note?: string;
	/** Kinds below it in the hierarchy; 0 for a class that does not unfold. */
	children: number;
	/** Its website path, relative to the site's origin. */
	path: string;
}

export interface ProductBrowserSnapshot {
	experience: typeof PRODUCT_BROWSER_EXPERIENCE_ID;
	version: number;
	state: ProductBrowserState;
	/** The class the state names; absent at the entry. */
	current?: ProductClassSummary;
	/** Ancestors, outermost first, ending with the current class when it is unfolded. */
	trail: ProductClassSummary[];
	/** The classes on show: the current class's kinds, or the class alone when it has none. */
	shown: ProductClassSummary[];
	/** Whether `shown` are choices one level down (true) or the current class itself (false). */
	unfolded: boolean;
	/** Where `up` leads; absent at the entry. */
	up?: ProductBrowserState;
	/** The website path of this state. */
	path: string;
	/** The disclaimer every reader must get with the hierarchy. */
	caveat: string;
}

const CAVEAT =
	'The hierarchy is illustrative, transcribed from one reference, incomplete on purpose (no kinds were invented) and not an industry classification. A provisional or unresolved depiction says what is assumed.';

export const productBrowserPath = (classId: string): string =>
	classId === '' ? PRODUCT_BROWSER_PATH : `${PRODUCT_BROWSER_PATH}/${classId}`;

const classes = HEAT_PUMP_CLASSES;
const byId = new Map(classes.map((productClass) => [productClass.id, productClass]));

function summary(productClass: ProductClass): ProductClassSummary {
	return {
		id: productClass.id,
		label: productClass.label,
		glyph: productClass.glyph,
		depiction: productClass.depiction,
		...(productClass.note ? { note: productClass.note } : {}),
		children: childClasses(classes, productClass.id).length,
		path: productBrowserPath(productClass.id),
	};
}

/** "Heat Pump › Air-to-Water › Split": a class named by its place, since labels repeat. */
export function classPathLabel(id: string): string {
	const labels: string[] = [];
	for (let at: string | undefined = id; at !== undefined; at = parentClassId(at)) {
		const found = byId.get(at);
		if (found) labels.unshift(found.label);
	}
	return labels.join(' › ');
}

const words = (text: string) =>
	text
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((word) => word.length > 0);

export interface ProductClassMatch {
	id: string;
	label: string;
	/** The class named by its place in the hierarchy. */
	place: string;
	path: string;
}

/**
 * Classes whose place in the hierarchy contains every word of `query` (labels and id segments),
 * fewest levels first: "split indoor" finds the split system's indoor unit, not every indoor unit.
 */
export function findProductClasses(query: string, limit = 8): ProductClassMatch[] {
	const wanted = words(query);
	if (wanted.length === 0) return [];
	return classes
		.map((productClass) => {
			const haystack = new Set([...words(classPathLabel(productClass.id)), ...words(productClass.id)]);
			const matched = wanted.every((word) => [...haystack].some((have) => have.startsWith(word)));
			// Label words the query did not ask for: "Outdoor Unit" answers "split outdoor" better than
			// "Indoor Unit & Outdoor Unit" does.
			const extra = words(productClass.label).filter((have) => !wanted.some((word) => have.startsWith(word))).length;
			return { productClass, matched, depth: productClass.id.split('/').length, extra };
		})
		.filter((entry) => entry.matched)
		.sort((a, b) => a.depth - b.depth || a.extra - b.extra || a.productClass.id.localeCompare(b.productClass.id))
		.slice(0, limit)
		.map(({ productClass }) => ({
			id: productClass.id,
			label: productClass.label,
			place: classPathLabel(productClass.id),
			path: productBrowserPath(productClass.id),
		}));
}

function viewOf(state: ProductBrowserState): ClassView {
	return classView(classes, state.classId) ?? (classView(classes, '') as ClassView);
}

const CLASS_ID_SCHEMA = {
	type: 'string',
	maxLength: 160,
	description:
		'A class id: the path from the root, kebab-case segments joined by "/", e.g. "heat-pump/air-to-water/split". Empty for the entry.',
} as const;

const ACTIONS: readonly ExperienceAction<ProductBrowserState>[] = [
	{
		name: 'view',
		description:
			'Read what is on show now: the current class, its place in the hierarchy and the kinds it unfolds into.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		readOnly: true,
		apply: (state) => ({ ok: true, state }),
	},
	{
		name: 'open',
		description:
			'Select a product class. A class with kinds unfolds into them; a class without kinds is shown on its own. Use find first when only a name is known.',
		inputSchema: {
			type: 'object',
			properties: { classId: CLASS_ID_SCHEMA },
			required: ['classId'],
			additionalProperties: false,
		},
		readOnly: false,
		apply: (_state, input) => {
			const classId = typeof input.classId === 'string' ? input.classId.trim().replace(/^\/+|\/+$/g, '') : undefined;
			if (classId === undefined) return { ok: false, refusal: 'invalid_input', message: 'classId must be a string.' };
			if (classId !== '' && !byId.has(classId)) {
				const near = findProductClasses(classId.split('/').pop() ?? classId, 3);
				return {
					ok: false,
					refusal: 'not_found',
					message: `No class "${classId}".${near.length > 0 ? ` Close matches: ${near.map((match) => match.id).join(', ')}.` : ' Use find to look one up by name.'}`,
				};
			}
			return { ok: true, state: { classId } };
		},
	},
	{
		name: 'up',
		description: 'Step one level up the hierarchy: collapse the current class back into its parent.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		readOnly: false,
		apply: (state) => {
			const up = upFrom(viewOf(state));
			if (up === undefined)
				return { ok: false, refusal: 'at_root', message: 'Already at the entry; there is nothing above it.' };
			return { ok: true, state: { classId: up } };
		},
	},
	{
		name: 'find',
		description:
			'Look up product classes by name, e.g. "split outdoor unit" or "brine". Returns ids to open; changes nothing.',
		inputSchema: {
			type: 'object',
			properties: { query: { type: 'string', minLength: 1, maxLength: 120 } },
			required: ['query'],
			additionalProperties: false,
		},
		readOnly: true,
		apply: (state, input) => {
			if (typeof input.query !== 'string' || input.query.trim() === '') {
				return { ok: false, refusal: 'invalid_input', message: 'query must be a non-empty string.' };
			}
			return { ok: true, state, answer: { matches: findProductClasses(input.query.slice(0, 120)) } };
		},
	},
];

const trimSlashes = (text: string) => text.trim().replace(/^\/+|\/+$/g, '');

function parseState(value: unknown): ProductBrowserState | undefined {
	if (typeof value !== 'object' || value === null) return undefined;
	const classId = (value as { classId?: unknown }).classId;
	if (typeof classId !== 'string') return undefined;
	return classId === '' || byId.has(classId) ? { classId } : undefined;
}

function describe(snapshot: ProductBrowserSnapshot): string {
	const lines: string[] = [];
	const name = (entry: ProductClassSummary) =>
		`${entry.label} (\`${entry.id}\`${entry.depiction === 'settled' ? '' : `, ${entry.depiction}`}${entry.children > 0 ? `, ${entry.children} kinds` : ''})`;
	if (!snapshot.current) lines.push('**3D Product Browser** — entry. Open a class to unfold it.');
	else lines.push(`**${classPathLabel(snapshot.current.id)}**`);
	if (snapshot.current?.note) lines.push(`> ${snapshot.current.note}`);
	if (snapshot.unfolded || !snapshot.current) {
		lines.push('', snapshot.current ? 'Unfolds into:' : 'Classes:');
		for (const entry of snapshot.shown) lines.push(`- ${name(entry)}`);
	} else {
		lines.push('', `${name(snapshot.current)} has no kinds below it.`);
	}
	lines.push('', `_${snapshot.caveat}_`);
	return lines.join('\n');
}

export const PRODUCT_BROWSER_EXPERIENCE: ExperienceContract<ProductBrowserState, ProductBrowserSnapshot> = {
	id: PRODUCT_BROWSER_EXPERIENCE_ID,
	title: '3D Product Browser — heat pumps',
	summary:
		'Navigate an illustrative heat-pump product hierarchy through functional glyphs: each class is a small 3D picture of what it is, and selecting one unfolds it into its kinds.',
	version: 1,
	initialState: { classId: '' },
	stateSchema: {
		type: 'object',
		properties: { classId: CLASS_ID_SCHEMA },
		required: ['classId'],
		additionalProperties: false,
	},
	parseState,
	addressing: {
		path: PRODUCT_BROWSER_PATH,
		toParams: (state): Record<string, string> => (state.classId === '' ? {} : { class: state.classId }),
		fromParams(params) {
			const raw = params.get('class') ?? '';
			const state = raw.length > 160 ? undefined : parseState({ classId: trimSlashes(raw) });
			return state
				? { state, issues: [] }
				: { state: undefined, issues: [{ field: 'classId', message: `No product class "${raw.slice(0, 160)}".` }] };
		},
		toSuffix: (state) => (state.classId === '' ? '' : `/${state.classId}`),
		fromSuffix: (suffix) => (suffix.length > 160 ? undefined : parseState({ classId: trimSlashes(suffix) })),
	},
	actions: ACTIONS,
	snapshot(state) {
		const view = viewOf(state);
		const up = upFrom(view);
		return {
			experience: PRODUCT_BROWSER_EXPERIENCE_ID,
			version: 1,
			state: { classId: view.current?.id ?? '' },
			...(view.current ? { current: summary(view.current) } : {}),
			trail: view.trail.map(summary),
			shown: view.shown.map(summary),
			unfolded: view.unfolded,
			...(up !== undefined ? { up: { classId: up } } : {}),
			path: productBrowserPath(view.current?.id ?? ''),
			caveat: CAVEAT,
		};
	},
	describe,
};
